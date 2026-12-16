import { Injectable, NotFoundException } from '@nestjs/common';
import { ActivityType, DealStage, LeadStatus, Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AutomationService } from '../automation/automation.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { pageArgs, paginated } from '../common/dto/pagination.dto';
import { canAccessOwned, ownerScope } from '../common/utils/ownership';
import { assertNotArchived } from '../common/utils/archived';
import { assertLinksUsable } from '../common/utils/links';
import { withNumericValue } from '../common/utils/decimal';
import { resolveAssignedUser } from '../common/utils/assignment';
import { LeadsService } from '../leads/leads.service';
import { recordLeadStatus } from '../leads/lead-status-history';
import {
  assembleBoard, BOARD_CLOSED_LIMIT, BOARD_CLOSED_STAGES, BOARD_OPEN_LIMIT, BOARD_OPEN_STAGES, BOARD_STAGES,
  BoardCard, closedSince,
} from './deal-board';
import { BoardDealsDto } from './dto/board-deals.dto';
import { computeStageChange } from './deal-stage.rules';
import { ChangeStageDto } from './dto/change-stage.dto';
import { capRows, CsvExport, EXPORT_FETCH_ROWS, isoDate, money } from '../common/utils/csv-export';
import { CsvColumn, toCsv } from '../common/utils/csv';
import { STAGE_LABEL } from '../common/utils/labels';
import { CreateDealDto } from './dto/create-deal.dto';
import { ExportDealsDto } from './dto/export-deals.dto';
import { ListDealsDto } from './dto/list-deals.dto';
import { UpdateDealDto } from './dto/update-deal.dto';

const nameSelect = { select: { id: true, name: true } } as const;

/** What list rows and write responses include. */
const rowInclude = {
  lead: nameSelect,
  company: nameSelect,
  owner: nameSelect,
} satisfies Prisma.DealInclude;

type DealExportRow = Prisma.DealGetPayload<{ include: typeof rowInclude }>;

const DEAL_CSV_COLUMNS: CsvColumn<DealExportRow>[] = [
  { header: 'Title', value: (d) => d.title },
  { header: 'Lead', value: (d) => d.lead.name },
  { header: 'Company', value: (d) => d.company?.name },
  { header: 'Stage', value: (d) => STAGE_LABEL[d.stage] },
  { header: 'Value', value: (d) => money(d.value) },
  { header: 'Expected close', value: (d) => isoDate(d.expectedCloseDate, 'UTC') },
  { header: 'Closed', value: (d) => isoDate(d.closedAt) },
  { header: 'Owner', value: (d) => d.owner.name },
  { header: 'Archived', value: (d) => (d.archivedAt ? 'Yes' : 'No') },
  { header: 'Created', value: (d) => isoDate(d.createdAt) },
];

@Injectable()
export class DealsService {
  constructor(
    private prisma: PrismaService,
    private leads: LeadsService,
    private notifications: NotificationsService,
    private automation: AutomationService,
  ) {}

  // ---------- reads ----------

  /**
   * THE filter -> WHERE rule for deal lists. Shared by list() and exportCsv() so the CSV has
   * exactly the rows the list shows (same ownership scope, same filters).
   */
  buildWhere(q: ExportDealsDto, user: Pick<AuthUser, 'id' | 'role'>): Prisma.DealWhereInput {
    const isAdmin = user.role === Role.ADMIN;
    const search = q.search?.trim();
    return {
      ...ownerScope(user), // rep: ownerId = me, always
      ...(isAdmin && q.ownerId && { ownerId: q.ownerId }), // ignored for reps
      ...(q.includeArchived ? {} : { archivedAt: null }),
      ...(q.stage && { stage: q.stage }),
      ...(q.leadId && { leadId: q.leadId }),
      ...(q.companyId && { companyId: q.companyId }),
      ...(search && { title: { contains: search, mode: 'insensitive' } }),
    };
  }

  private orderBy(q: ExportDealsDto): Prisma.DealOrderByWithRelationInput[] {
    return [{ [q.sortBy]: q.sortOrder }, { id: 'asc' }]; // id = stable paging
  }

  async list(q: ListDealsDto, user: AuthUser) {
    const where = this.buildWhere(q, user);
    const [rows, total] = await Promise.all([
      this.prisma.deal.findMany({
        where,
        include: rowInclude,
        orderBy: this.orderBy(q),
        ...pageArgs(q),
      }),
      this.prisma.deal.count({ where }),
    ]);
    return paginated(rows.map(withNumericValue), total, q.page, q.pageSize);
  }

  /**
   * Kanban board: one column per stage, in pipeline order.
   *
   * Column contents (what `count` / `totalValue` mean):
   *  - open stages: ALL open (non-archived) deals in that stage; cards = the 50 most recently updated.
   *  - WON / LOST: only deals closed in the last 90 days (closedAt); cards = the 20 most recently closed.
   * count / totalValue always describe the whole column (via one groupBy), not just the cards shown.
   * Same visibility rules as the list: reps only see their own deals; admins may filter by owner.
   * Round trips: 1 groupBy + 6 findMany (relationJoins => one query each) sent in parallel.
   */
  async board(q: BoardDealsDto, user: AuthUser) {
    const now = new Date();
    const since = closedSince(now);
    const isAdmin = user.role === Role.ADMIN;
    const search = q.search?.trim();
    const base: Prisma.DealWhereInput = {
      ...ownerScope(user),
      ...(isAdmin && q.ownerId && { ownerId: q.ownerId }),
      archivedAt: null, // archived deals never appear on the board
      ...(search && { title: { contains: search, mode: 'insensitive' } }),
    };
    const closedWindow = { closedAt: { gte: since } };
    const stageWhere = (stage: DealStage): Prisma.DealWhereInput =>
      BOARD_CLOSED_STAGES.includes(stage) ? { ...base, stage, ...closedWindow } : { ...base, stage };
    const cardSelect = {
      id: true, title: true, value: true, stage: true, expectedCloseDate: true, closedAt: true,
      lead: nameSelect, company: nameSelect, owner: nameSelect,
    } satisfies Prisma.DealSelect;

    const [groups, ...columns] = await Promise.all([
      this.prisma.deal.groupBy({
        by: ['stage'],
        where: { AND: [base, { OR: [{ stage: { in: BOARD_OPEN_STAGES } }, { stage: { in: BOARD_CLOSED_STAGES }, ...closedWindow }] }] },
        _count: { _all: true },
        _sum: { value: true },
      }),
      ...BOARD_STAGES.map((stage) =>
        this.prisma.deal.findMany({
          where: stageWhere(stage),
          select: cardSelect,
          orderBy: BOARD_CLOSED_STAGES.includes(stage)
            ? [{ closedAt: 'desc' }, { id: 'asc' }]
            : [{ updatedAt: 'desc' }, { id: 'asc' }],
          take: BOARD_CLOSED_STAGES.includes(stage) ? BOARD_CLOSED_LIMIT : BOARD_OPEN_LIMIT,
        }),
      ),
    ]);

    const cards: Partial<Record<DealStage, BoardCard[]>> = {};
    BOARD_STAGES.forEach((stage, i) => { cards[stage] = columns[i].map(withNumericValue); });
    return assembleBoard(
      groups.map((g) => ({ stage: g.stage, count: g._count._all, totalValue: Number(g._sum.value ?? 0) })),
      cards,
    );
  }

  /** CSV of the same rows as list() (all pages, capped). */
  async exportCsv(q: ExportDealsDto, user: AuthUser): Promise<CsvExport> {
    const found = await this.prisma.deal.findMany({
      where: this.buildWhere(q, user),
      include: rowInclude,
      orderBy: this.orderBy(q),
      take: EXPORT_FETCH_ROWS,
    });
    const { rows, truncated } = capRows(found);
    return { csv: toCsv(DEAL_CSV_COLUMNS, rows), truncated };
  }

  async get(id: string, user: AuthUser) {
    // One query: the access rule (ownerScope) is part of the WHERE; null => 404
    const deal = await this.prisma.deal.findFirst({
      where: { id, ...ownerScope(user) },
      include: {
        ...rowInclude,
        lead: { select: { id: true, name: true, ownerId: true } },
        contact: { select: { id: true, firstName: true, lastName: true, email: true } },
        history: { orderBy: { changedAt: 'desc' }, include: { changedBy: nameSelect } },
        activities: { orderBy: { createdAt: 'desc' }, include: { author: nameSelect } },
        tasks: { orderBy: { dueDate: 'asc' }, include: { assignee: nameSelect } },
      },
    });
    if (!deal) throw new NotFoundException('Deal not found');
    const { ownerId: leadOwnerId, ...lead } = deal.lead;
    return {
      ...withNumericValue(deal),
      lead: { ...lead, canOpen: canAccessOwned(user, leadOwnerId) }, // a rep may own a deal on someone else's lead
      tasks: deal.tasks.map((t) => ({ ...t, canUpdate: canAccessOwned(user, t.assigneeId) })),
    };
  }

  /** Admin: any deal. Rep: only their own. Anything else is a 404 (existence is not revealed). */
  async findAccessibleOrThrow(id: string, user: Pick<AuthUser, 'id' | 'role'>) {
    const deal = await this.prisma.deal.findFirst({ where: { id, ...ownerScope(user) } });
    if (!deal) throw new NotFoundException('Deal not found');
    return deal;
  }

  // ---------- writes ----------

  async create(dto: CreateDealDto, user: AuthUser) {
    // A rep can only attach deals to their own leads (someone else's lead => 404)
    const lead = await this.leads.findAccessibleOrThrow(dto.leadId, user);
    assertNotArchived(lead, 'lead');
    const companyId = dto.companyId === undefined ? lead.companyId : dto.companyId;
    const contactId = dto.contactId === undefined ? lead.contactId : dto.contactId;
    // Admin default owner: the lead's owner while that user is active, otherwise the admin
    const [ownerId] = await Promise.all([
      resolveAssignedUser(this.prisma, dto.ownerId, user, lead.ownerId, 'deal', { fallbackIsDefault: true }),
      // The lead's own links are not re-checked (the lead may point at a company archived since)
      assertLinksUsable(this.prisma, { companyId, contactId }, { companyId: lead.companyId, contactId: lead.contactId }),
    ]);

    const stage = dto.stage ?? 'NEW_OPPORTUNITY';
    const { closedAt } = computeStageChange(null, stage); // WON/LOST at creation => closedAt set

    // Deal + its first history row (fromStage = null) are saved together or not at all
    const created = await this.prisma.$transaction(async (tx) => {
      const deal = await tx.deal.create({
        data: {
          title: dto.title, value: dto.value, stage, closedAt, ownerId, leadId: lead.id,
          expectedCloseDate: dto.expectedCloseDate ? new Date(dto.expectedCloseDate) : null,
          companyId, contactId,
        },
        include: rowInclude,
      });
      await tx.dealStageHistory.create({
        data: { dealId: deal.id, fromStage: null, toStage: stage, changedById: user.id },
      });
      // Created straight into Proposal or Won counts as moving into it
      if (stage === DealStage.WON) await this.convertLeadOnWin(tx, deal, user.id);
      await this.automation.onDealStageChanged(tx, { deal, previousStage: null, newStage: stage, actorId: user.id });
      return deal;
    });
    return withNumericValue(created);
  }

  async update(id: string, dto: UpdateDealDto, user: AuthUser) {
    const existing = await this.findAccessibleOrThrow(id, user);
    assertNotArchived(existing, 'deal');
    const [ownerId] = await Promise.all([
      resolveAssignedUser(this.prisma, dto.ownerId, user, existing.ownerId, 'deal'),
      assertLinksUsable(this.prisma, dto, existing),
    ]);
    const updated = await this.prisma.deal.update({
      where: { id },
      data: {
        title: dto.title, value: dto.value, ownerId,
        // undefined = untouched, null = clear
        expectedCloseDate: dto.expectedCloseDate === undefined ? undefined : dto.expectedCloseDate ? new Date(dto.expectedCloseDate) : null,
        companyId: dto.companyId, contactId: dto.contactId,
      },
      include: rowInclude,
    });
    return withNumericValue(updated);
  }

  /**
   * Stage + closedAt + history row (+ optional note) + lead conversion on Won + automation (tasks), all in ONE transaction.
   *
   * The deal row is locked (SELECT ... FOR UPDATE) and its CURRENT stage is read inside the transaction,
   * so two moves at the same time run one after the other and each sees the other's result. That keeps
   * history, closedAt and notifications true when a button is double-clicked or two users move the same deal.
   * Moving a deal to the stage it is already in is a no-op (200, deal returned unchanged, no history row,
   * no notification, no automation); if a note was sent it is saved as a plain note on the deal.
   */
  async changeStage(id: string, dto: ChangeStageDto, user: AuthUser) {
    await this.findAccessibleOrThrow(id, user); // 404 for other reps' deals, before any lock is taken

    const updated = await this.prisma.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<{ stage: DealStage; archivedAt: Date | null }[]>`SELECT "stage", "archivedAt" FROM "Deal" WHERE "id" = ${id}::uuid FOR UPDATE`;
      if (!locked) throw new NotFoundException('Deal not found');
      assertNotArchived(locked, 'deal'); // archived deals are read-only, a stage change included
      const fromStage = locked.stage;

      if (dto.stage === fromStage) {
        if (dto.note) {
          await tx.activity.create({
            data: { type: ActivityType.NOTE, body: dto.note.slice(0, 5000), dealId: id, authorId: user.id },
          });
        }
        return tx.deal.findUniqueOrThrow({ where: { id }, include: rowInclude });
      }

      const { closedAt } = computeStageChange(fromStage, dto.stage, new Date());
      const result = await tx.deal.update({ where: { id }, data: { stage: dto.stage, closedAt }, include: rowInclude });
      await tx.dealStageHistory.create({
        data: { dealId: id, fromStage, toStage: dto.stage, changedById: user.id },
      });
      await this.notifications.dealStageChanged(tx, result, fromStage, dto.stage, user.id);
      if (dto.stage === DealStage.WON) await this.convertLeadOnWin(tx, result, user.id);
      await this.automation.onDealStageChanged(tx, { deal: result, previousStage: fromStage, newStage: dto.stage, actorId: user.id });
      if (dto.note) {
        await tx.activity.create({
          data: {
            type: ActivityType.NOTE,
            body: `Stage changed from ${STAGE_LABEL[fromStage]} to ${STAGE_LABEL[dto.stage]}: ${dto.note}`.slice(0, 5000),
            dealId: id,
            authorId: user.id,
          },
        });
      }
      return result;
    });
    return withNumericValue(updated);
  }

  /**
   * CORE RULE (not an automation rule, so it cannot be switched off): a deal moving INTO Won converts
   * its lead and leaves a note on the lead, in the deal's transaction. Skipped when the lead is archived
   * or already Converted. Moving the deal out of Won later does NOT un-convert the lead.
   * The lead rules (e.g. Qualified follow-up) are not triggered: Converted is written directly.
   */
  private async convertLeadOnWin(tx: Prisma.TransactionClient, deal: { title: string; leadId: string }, actorId: string) {
    const lead = await tx.lead.findUnique({ where: { id: deal.leadId }, select: { id: true, status: true, archivedAt: true } });
    if (!lead || lead.archivedAt || lead.status === LeadStatus.CONVERTED) return;
    await tx.lead.update({ where: { id: lead.id }, data: { status: LeadStatus.CONVERTED } });
    await recordLeadStatus(tx, lead.id, lead.status, LeadStatus.CONVERTED, actorId);
    await tx.activity.create({
      data: {
        type: ActivityType.NOTE,
        body: `Status set to Converted because deal ${deal.title} was won`.slice(0, 5000),
        leadId: lead.id,
        authorId: actorId,
      },
    });
  }

  archive(id: string, user: AuthUser) {
    return this.setArchived(id, user, new Date());
  }

  restore(id: string, user: AuthUser) {
    return this.setArchived(id, user, null);
  }

  private async setArchived(id: string, user: AuthUser, archivedAt: Date | null) {
    const existing = await this.findAccessibleOrThrow(id, user);
    if (!archivedAt && existing.archivedAt) {
      // Restoring a deal under an archived lead would leave an open deal on a hidden lead: restore the lead instead
      const lead = await this.prisma.lead.findUniqueOrThrow({ where: { id: existing.leadId }, select: { archivedAt: true } });
      assertNotArchived(lead, 'lead');
    }
    // Archiving twice must not move archivedAt: a lead's restore finds its deals by that exact timestamp
    const data = archivedAt && existing.archivedAt ? {} : { archivedAt };
    const deal = await this.prisma.deal.update({ where: { id }, data, include: rowInclude });
    return withNumericValue(deal);
  }
}
