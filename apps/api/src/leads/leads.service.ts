import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DealStage, Prisma, Role, TaskSource, TaskStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AutomationService } from '../automation/automation.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { pageArgs, paginated } from '../common/dto/pagination.dto';
import { canAccessOwned, ownerScope } from '../common/utils/ownership';
import { assertNotArchived } from '../common/utils/archived';
import { assertLinksUsable } from '../common/utils/links';
import { withNumericValue } from '../common/utils/decimal';
import { capRows, CsvExport, EXPORT_FETCH_ROWS, isoDate } from '../common/utils/csv-export';
import { CsvColumn, toCsv } from '../common/utils/csv';
import {
  ImportColumn, ImportCsvDto, foldName, ImportOutcome, ImportRecord, ImportIssue, RowResult, listLabels, matchEnum, normalizeLabel,
  runCsvImport, validateWithDto,
} from '../common/utils/csv-import';
import { PRIORITY_LABEL, SOURCE_LABEL, STATUS_LABEL } from '../common/utils/labels';
import { CreateLeadDto } from './dto/create-lead.dto';
import { ExportLeadsDto } from './dto/export-leads.dto';
import { ListLeadsDto } from './dto/list-leads.dto';
import { UpdateLeadDto } from './dto/update-lead.dto';
import { recordLeadStatus } from './lead-status-history';
import { LeadScoreInput, scoreLead } from './lead-score';

/** Small related-record selects used by list and detail. */
const ownerSelect = { select: { id: true, name: true } } as const;
const companySelect = { select: { id: true, name: true } } as const;

const DAY = 86_400_000;
const OPEN_DEAL_STAGES = { notIn: [DealStage.WON, DealStage.LOST] };

/**
 * Extra relations for the score and the next follow-up. Everything is read in the same findMany
 * (Prisma batches each relation into one query for the whole page, never one per lead).
 */
function signalsInclude(now: Date) {
  return {
    _count: {
      select: {
        activities: { where: { createdAt: { gte: new Date(now.getTime() - 14 * DAY) } } },
        tasks: { where: { status: TaskStatus.PENDING, dueDate: { lt: now } } },
      },
    },
    // Existence check only: any activity in the last 30 days
    activities: { where: { createdAt: { gte: new Date(now.getTime() - 30 * DAY) } }, select: { id: true }, take: 1 },
    deals: { where: { archivedAt: null, stage: OPEN_DEAL_STAGES }, select: { value: true } },
    // Earliest pending task = the next follow-up
    tasks: {
      where: { status: TaskStatus.PENDING },
      orderBy: [{ dueDate: 'asc' as const }, { id: 'asc' as const }],
      take: 1,
      select: { id: true, title: true, dueDate: true },
    },
  } satisfies Prisma.LeadInclude;
}

export interface NextFollowUp { taskId: string; title: string; dueDate: Date; isOverdue: boolean }

const toNextFollowUp = (t: { id: string; title: string; dueDate: Date } | undefined, now: Date): NextFollowUp | null =>
  t ? { taskId: t.id, title: t.title, dueDate: t.dueDate, isOverdue: t.dueDate.getTime() < now.getTime() } : null;

type LeadWithSignals = Prisma.LeadGetPayload<{ include: ReturnType<typeof signalsInclude> }>;

/** Splits the loaded signals off the lead row and returns the public shape (score summary + follow-up). */
function withScoreAndFollowUp<T extends LeadWithSignals>(lead: T, now: Date) {
  const { _count, activities, deals, tasks, ...rest } = lead;
  const input: LeadScoreInput = {
    status: lead.status, priority: lead.priority, source: lead.source, createdAt: lead.createdAt,
    activitiesLast14Days: _count.activities,
    hasActivityLast30Days: activities.length > 0,
    openDealCount: deals.length,
    openDealValue: deals.reduce((s, d) => s + Number(d.value), 0),
    overdueTaskCount: _count.tasks,
  };
  const { score, band } = scoreLead(input, now);
  return { ...rest, score: { value: score, band }, nextFollowUp: toNextFollowUp(tasks[0], now) };
}

type LeadExportRow = Prisma.LeadGetPayload<{ include: { owner: typeof ownerSelect; company: typeof companySelect } }> & {
  nextFollowUp: NextFollowUp | null;
};

const LEAD_CSV_COLUMNS: CsvColumn<LeadExportRow>[] = [
  { header: 'Name', value: (l) => l.name },
  { header: 'Email', value: (l) => l.email },
  { header: 'Phone', value: (l) => l.phone },
  { header: 'Company', value: (l) => l.company?.name ?? l.companyName },
  { header: 'Source', value: (l) => SOURCE_LABEL[l.source] },
  { header: 'Status', value: (l) => STATUS_LABEL[l.status] },
  { header: 'Priority', value: (l) => PRIORITY_LABEL[l.priority] },
  { header: 'Owner', value: (l) => l.owner?.name ?? 'Unassigned' },
  { header: 'Notes', value: (l) => l.notes },
  { header: 'Archived', value: (l) => (l.archivedAt ? 'Yes' : 'No') },
  { header: 'Next follow-up', value: (l) => (l.nextFollowUp ? `${isoDate(l.nextFollowUp.dueDate)} ${l.nextFollowUp.title}` : '') },
  { header: 'Created', value: (l) => isoDate(l.createdAt) },
];

const LEAD_IMPORT_COLUMNS: ImportColumn[] = [
  { key: 'name', header: 'Name', required: true, aliases: ['Full name', 'Lead name', 'Lead'] },
  { key: 'email', header: 'Email', aliases: ['E-mail', 'Email address'] },
  { key: 'phone', header: 'Phone', aliases: ['Telephone', 'Mobile', 'Phone number'] },
  { key: 'company', header: 'Company', aliases: ['Company name', 'Organization', 'Organisation'] },
  { key: 'source', header: 'Source', aliases: ['Lead source'] },
  { key: 'status', header: 'Status' },
  { key: 'priority', header: 'Priority' },
  { key: 'owner', header: 'Owner', aliases: ['Owner email', 'Assigned to'] },
  { key: 'notes', header: 'Notes', aliases: ['Note', 'Comments'] },
  { key: 'archived', header: 'Archived', ignored: true },
  { key: 'nextFollowUp', header: 'Next follow-up', ignored: true },
  { key: 'created', header: 'Created', ignored: true },
];
const LEAD_PREVIEW_COLUMNS = ['Name', 'Email', 'Phone', 'Company', 'Source', 'Status', 'Priority', 'Owner', 'Notes'];

@Injectable()
export class LeadsService {
  constructor(private prisma: PrismaService, private automation: AutomationService, private notifications: NotificationsService) {}

  // ---------- reads ----------

  /**
   * THE filter -> WHERE rule for lead lists. Shared by list() and exportCsv(), so the CSV always
   * contains exactly the rows the list shows (same ownership scope, same filters).
   */
  buildWhere(q: ExportLeadsDto, user: Pick<AuthUser, 'id' | 'role'>, now = new Date()): Prisma.LeadWhereInput {
    const isAdmin = user.role === Role.ADMIN;
    return {
      ...ownerScope(user), // rep: ownerId = me, always
      // Only admins may filter by owner; for reps the param is ignored (scope above already wins)
      ...(isAdmin && q.ownerId && { ownerId: q.ownerId }),
      ...(q.includeArchived ? {} : { archivedAt: null }),
      ...(q.status && { status: q.status }),
      ...(q.source && { source: q.source }),
      ...(q.priority && { priority: q.priority }),
      ...(q.followUp && { tasks: this.followUpFilter(q.followUp, now) }),
      ...(q.search?.trim() && {
        OR: [
          { name: { contains: q.search.trim(), mode: 'insensitive' } },
          { email: { contains: q.search.trim(), mode: 'insensitive' } },
          { phone: { contains: q.search.trim(), mode: 'insensitive' } },
          { companyName: { contains: q.search.trim(), mode: 'insensitive' } },
          { company: { is: { name: { contains: q.search.trim(), mode: 'insensitive' } } } },
        ],
      }),
    };
  }

  /** followUp filter, on the lead's PENDING tasks (the same rows that define `nextFollowUp`). */
  private followUpFilter(f: NonNullable<ExportLeadsDto['followUp']>, now: Date): Prisma.TaskListRelationFilter {
    const pending = { status: TaskStatus.PENDING };
    if (f === 'none') return { none: pending };
    if (f === 'overdue') return { some: { ...pending, dueDate: { lt: now } } };
    return { some: { ...pending, dueDate: { gte: now, lte: new Date(now.getTime() + 7 * DAY) } } };
  }

  /** `id` as tie-breaker keeps pages (and exports) stable when many rows share the sort value. */
  private orderBy(q: ExportLeadsDto): Prisma.LeadOrderByWithRelationInput[] {
    return [{ [q.sortBy]: q.sortOrder }, { id: 'asc' }];
  }

  async list(q: ListLeadsDto, user: AuthUser) {
    const now = new Date();
    const where = this.buildWhere(q, user, now);
    // Read-only page + count needs no transaction; Promise.all sends both queries at once
    // instead of BEGIN / q1 / q2 / COMMIT (4 sequential round trips).
    const [rows, total] = await Promise.all([
      this.prisma.lead.findMany({
        where,
        include: { owner: ownerSelect, company: companySelect, ...signalsInclude(now) },
        orderBy: this.orderBy(q),
        ...pageArgs(q),
      }),
      this.prisma.lead.count({ where }),
    ]);
    return paginated(rows.map((r) => withScoreAndFollowUp(r, now)), total, q.page, q.pageSize);
  }

  /** CSV of the same rows as list() (all pages, capped). */
  async exportCsv(q: ExportLeadsDto, user: AuthUser): Promise<CsvExport> {
    const now = new Date();
    const found = await this.prisma.lead.findMany({
      where: this.buildWhere(q, user, now),
      include: { owner: ownerSelect, company: companySelect, ...signalsInclude(now) },
      orderBy: this.orderBy(q),
      take: EXPORT_FETCH_ROWS,
    });
    const { rows, truncated } = capRows(found.map((r) => withScoreAndFollowUp(r, now)));
    return { csv: toCsv(LEAD_CSV_COLUMNS, rows), truncated };
  }

  async get(id: string, user: AuthUser) {
    // One query: the access rule (ownerScope) is part of the WHERE; null => 404
    const lead = await this.prisma.lead.findFirst({
      where: { id, ...ownerScope(user) },
      include: {
        owner: ownerSelect,
        company: companySelect,
        contact: { select: { id: true, firstName: true, lastName: true, email: true } },
        deals: {
          where: { archivedAt: null },
          select: { id: true, title: true, stage: true, value: true, ownerId: true, owner: ownerSelect },
          orderBy: { createdAt: 'desc' },
        },
        activities: { orderBy: { createdAt: 'desc' }, include: { author: ownerSelect } },
        statusHistory: { orderBy: [{ changedAt: 'desc' }, { id: 'asc' }], include: { changedBy: ownerSelect } },
        tasks: { orderBy: { dueDate: 'asc' }, include: { assignee: ownerSelect } },
      },
    });
    if (!lead) throw new NotFoundException('Lead not found');

    // The detail already loads every activity, deal and task, so the score needs no extra query
    const now = new Date();
    const open = lead.deals.filter((d) => d.stage !== DealStage.WON && d.stage !== DealStage.LOST);
    const pending = lead.tasks.filter((t) => t.status === TaskStatus.PENDING); // already sorted by dueDate
    const score = scoreLead({
      status: lead.status, priority: lead.priority, source: lead.source, createdAt: lead.createdAt,
      activitiesLast14Days: lead.activities.filter((a) => a.createdAt.getTime() >= now.getTime() - 14 * DAY).length,
      hasActivityLast30Days: lead.activities.some((a) => a.createdAt.getTime() >= now.getTime() - 30 * DAY),
      openDealCount: open.length,
      openDealValue: open.reduce((s, d) => s + Number(d.value), 0),
      overdueTaskCount: pending.filter((t) => t.dueDate.getTime() < now.getTime()).length,
    }, now);
    return {
      ...lead,
      // canOpen / canUpdate: what THIS viewer may do with each linked row (a rep can only open own deals and change own tasks)
      deals: lead.deals.map((d) => ({ ...withNumericValue(d), canOpen: canAccessOwned(user, d.ownerId) })),
      tasks: lead.tasks.map((t) => ({ ...t, canUpdate: canAccessOwned(user, t.assigneeId) })),
      score,
      nextFollowUp: toNextFollowUp(pending[0], now),
    };
  }

  /**
   * THE access rule for a single lead: admin can load any, a rep only their own.
   * Anything else is a 404 (we don't reveal that another rep's lead exists).
   * Archived leads are still returned so they can be viewed/restored.
   * Other modules (tasks, activities, AI) can reuse this.
   */
  async findAccessibleOrThrow(id: string, user: Pick<AuthUser, 'id' | 'role'>) {
    const lead = await this.prisma.lead.findFirst({ where: { id, ...ownerScope(user) } });
    if (!lead) throw new NotFoundException('Lead not found');
    return lead;
  }

  // ---------- writes ----------

  async create(dto: CreateLeadDto, user: AuthUser) {
    const [ownerId] = await Promise.all([this.resolveOwner(dto.ownerId, user, null), this.assertLinksExist(dto)]);
    // Same transaction as the automation, so a lead created as QUALIFIED gets its task atomically
    return this.prisma.$transaction((tx) => this.createInTx(tx, dto, ownerId, user.id));
  }

  /**
   * THE creation rule, usable inside any transaction (create() and the CSV import both call it):
   * insert the lead, then let the automation react to "lead created" and "created with status X".
   */
  private async createInTx(tx: Prisma.TransactionClient, dto: CreateLeadDto, ownerId: string | null, actorId: string) {
    const created = await tx.lead.create({
      data: {
        name: dto.name, email: dto.email, phone: dto.phone, companyName: dto.companyName,
        companyId: dto.companyId, contactId: dto.contactId, source: dto.source,
        status: dto.status, priority: dto.priority, notes: dto.notes, ownerId,
      },
      include: { owner: ownerSelect, company: companySelect },
    });
    await recordLeadStatus(tx, created.id, null, created.status, actorId);
    await this.automation.onLeadCreated(tx, created, actorId);
    await this.automation.onLeadStatusChanged(tx, {
      lead: created, previousStatus: null, newStatus: created.status, actorId,
    });
    await this.notifications.leadAssigned(tx, created, actorId); // no-op when the owner is the actor
    return created;
  }

  // ---------- CSV import ----------

  /**
   * Validate (dryRun) or import a CSV of leads. Rows are checked with the CreateLeadDto rules and
   * the same owner rule as the form; committing is all-or-nothing in ONE transaction, and each lead
   * goes through createInTx so a Qualified lead gets its follow-up task exactly once.
   */
  async importCsv(dto: ImportCsvDto, user: AuthUser): Promise<ImportOutcome> {
    type Row = { dto: CreateLeadDto; ownerId: string | null };
    return runCsvImport<Row>({
      dto,
      columns: LEAD_IMPORT_COLUMNS,
      previewColumns: LEAD_PREVIEW_COLUMNS,
      noun: 'lead',
      rows: (records, warnings) => this.checkLeadRows(records, warnings, user),
      commit: async (rows) => {
        await this.prisma.$transaction(
          async (tx) => {
            for (const r of rows) await this.createInTx(tx, r.dto, r.ownerId, user.id);
          },
          { timeout: 120_000, maxWait: 10_000 },
        );
      },
    });
  }

  private async checkLeadRows(
    records: ImportRecord[],
    _warnings: ImportIssue[],
    user: AuthUser,
  ): Promise<RowResult<{ dto: CreateLeadDto; ownerId: string | null }>[]> {
    const isAdmin = user.role === Role.ADMIN;
    const [users, companies] = await Promise.all([
      this.prisma.user.findMany({ select: { id: true, name: true, email: true, isActive: true } }),
      this.prisma.company.findMany({ where: { archivedAt: null }, select: { id: true, name: true } }),
    ]);
    const companyByName = new Map(companies.map((c) => [foldName(c.name), c]));
    const seenEmail = new Map<string, number>();

    return records.map((rec): RowResult<{ dto: CreateLeadDto; ownerId: string | null }> => {
      const c = rec.cells;
      const errors: RowResult<unknown>['errors'] = [];
      const bad = (column: string, message: string) => errors.push({ column, message });

      const enumValue = <K extends string>(column: string, labels: Record<K, string>): K | undefined => {
        const raw = c[column.toLowerCase()];
        if (!raw) return undefined;
        const code = matchEnum(raw, labels);
        if (!code) bad(column, `${column} "${raw}" is not valid. Use one of: ${listLabels(labels)}.`);
        return code;
      };
      const source = enumValue('Source', SOURCE_LABEL);
      const status = enumValue('Status', STATUS_LABEL);
      const priority = enumValue('Priority', PRIORITY_LABEL);

      // Company: an existing company by name is linked, anything else stays free text
      const companyText = c.company || undefined;
      const linked = companyText ? companyByName.get(foldName(companyText)) : undefined;

      const { dto, errors: dtoErrors } = validateWithDto(
        CreateLeadDto,
        {
          name: c.name, email: c.email || undefined, phone: c.phone || undefined, notes: c.notes || undefined,
          companyName: linked ? undefined : companyText, companyId: linked?.id, source, status, priority,
        },
        { name: 'Name', email: 'Email', phone: 'Phone', companyName: 'Company', notes: 'Notes' },
      );
      errors.push(...dtoErrors);

      // Owner
      let ownerId: string | null = user.id;
      let ownerName = user.name;
      const ownerCell = c.owner;
      if (ownerCell) {
        if (normalizeLabel(ownerCell) === 'unassigned') {
          if (isAdmin) { ownerId = null; ownerName = 'Unassigned'; }
          else bad('Owner', 'Only an admin can leave a lead unassigned.');
        } else {
          const n = ownerCell.trim().toLowerCase();
          const byEmail = users.filter((u) => u.email.toLowerCase() === n);
          const matches = byEmail.length ? byEmail : users.filter((u) => foldName(u.name) === foldName(ownerCell));
          if (matches.length === 0) bad('Owner', `Owner "${ownerCell}" does not match any user. Use the user's email or full name.`);
          else if (matches.length > 1) bad('Owner', `Owner "${ownerCell}" matches more than one user. Use the email address.`);
          else if (!isAdmin && matches[0].id !== user.id) bad('Owner', 'Only an admin can assign a lead to another user.');
          else if (!matches[0].isActive) bad('Owner', `Owner "${ownerCell}" is an inactive user.`);
          else { ownerId = matches[0].id; ownerName = matches[0].name; }
        }
      }

      // Duplicate email inside the file
      if (dto.email) {
        const first = seenEmail.get(dto.email);
        if (first) bad('Email', `Duplicate email: ${dto.email} is already used in row ${first}.`);
        else seenEmail.set(dto.email, rec.row);
      }

      return {
        row: rec.row,
        errors,
        data: { dto, ownerId },
        values: {
          Name: dto.name ?? c.name, Email: dto.email ?? '', Phone: dto.phone ?? '',
          Company: linked?.name ?? dto.companyName ?? '',
          Source: SOURCE_LABEL[source ?? 'OTHER'], Status: STATUS_LABEL[status ?? 'NEW'], Priority: PRIORITY_LABEL[priority ?? 'MEDIUM'],
          Owner: ownerName, Notes: dto.notes ?? '',
        },
      };
    });
  }

  async update(id: string, dto: UpdateLeadDto, user: AuthUser) {
    const existing = await this.findAccessibleOrThrow(id, user);
    assertNotArchived(existing, 'lead');
    const [ownerId] = await Promise.all([this.resolveOwner(dto.ownerId, user, existing.ownerId), this.assertLinksExist(dto, existing)]);

    // Did the status actually change? (PATCH with the same status is not a change.)
    const statusChangedTo = dto.status && dto.status !== existing.status ? dto.status : null;

    // Everything runs in ONE transaction so the automation can join it and
    // either both the status change and the follow-up task are saved, or neither.
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.lead.update({
        where: { id },
        data: {
          name: dto.name, email: dto.email, phone: dto.phone, companyName: dto.companyName,
          companyId: dto.companyId, contactId: dto.contactId, source: dto.source,
          status: dto.status, priority: dto.priority, notes: dto.notes, ownerId,
        },
        include: { owner: ownerSelect, company: companySelect },
      });

      if (statusChangedTo) {
        await recordLeadStatus(tx, id, existing.status, statusChangedTo, user.id);
        // Automation runs inside this transaction (QUALIFIED => one follow-up task per lead)
        await this.automation.onLeadStatusChanged(tx, {
          lead: updated, previousStatus: existing.status, newStatus: statusChangedTo, actorId: user.id,
        });
      }
      if (updated.ownerId !== existing.ownerId) {
        const moved = updated.ownerId ? await this.moveOpenWork(tx, id, updated.ownerId) : {};
        await this.notifications.leadAssigned(tx, updated, user.id, moved);
      }
      return updated;
    });
  }

  /**
   * The lead has a new owner (a user, not "unassigned"): its open work follows it, in the same transaction,
   * so one rep does not keep deals and tasks on a lead only another rep can open.
   *  - open deals (not Won/Lost, not archived) move to the new owner. Won and Lost deals keep their owner (history).
   *  - pending automatic tasks (First contact, follow-ups) on the lead and on those deals move too. Manual tasks stay.
   * Returns how many deals and tasks moved (used in the notification).
   */
  private async moveOpenWork(tx: Prisma.TransactionClient, leadId: string, newOwnerId: string) {
    const openDeals = await tx.deal.findMany({
      where: { leadId, archivedAt: null, stage: OPEN_DEAL_STAGES, NOT: { ownerId: newOwnerId } },
      select: { id: true },
    });
    const dealIds = openDeals.map((d) => d.id);
    if (dealIds.length) await tx.deal.updateMany({ where: { id: { in: dealIds } }, data: { ownerId: newOwnerId } });
    const tasks = await tx.task.updateMany({
      where: {
        status: TaskStatus.PENDING, source: TaskSource.AUTOMATION, NOT: { assigneeId: newOwnerId },
        OR: [{ leadId }, ...(dealIds.length ? [{ dealId: { in: dealIds } }] : [])],
      },
      data: { assigneeId: newOwnerId },
    });
    return { deals: dealIds.length, tasks: tasks.count };
  }

  archive(id: string, user: AuthUser) {
    return this.setArchived(id, user, true);
  }

  restore(id: string, user: AuthUser) {
    return this.setArchived(id, user, false);
  }

  /**
   * Archive / restore a lead, with its open deals, in one transaction.
   *  - Archiving also archives the lead's OPEN deals (not Won/Lost, not already archived) with the SAME
   *    archivedAt as the lead. Won and Lost deals are untouched, so won revenue stays true.
   *  - Restoring brings back exactly the deals whose archivedAt equals the lead's archivedAt, so a deal
   *    someone archived on its own earlier stays archived.
   * Archiving an archived lead (or restoring a live one) changes nothing.
   */
  private async setArchived(id: string, user: AuthUser, archive: boolean) {
    const lead = await this.findAccessibleOrThrow(id, user);
    return this.prisma.$transaction(async (tx) => {
      if (archive && !lead.archivedAt) {
        const archivedAt = new Date();
        await tx.deal.updateMany({ where: { leadId: id, archivedAt: null, stage: OPEN_DEAL_STAGES }, data: { archivedAt } });
        return tx.lead.update({ where: { id }, data: { archivedAt }, include: { owner: ownerSelect, company: companySelect } });
      }
      if (!archive && lead.archivedAt) {
        await tx.deal.updateMany({ where: { leadId: id, archivedAt: lead.archivedAt }, data: { archivedAt: null } });
        return tx.lead.update({ where: { id }, data: { archivedAt: null }, include: { owner: ownerSelect, company: companySelect } });
      }
      return tx.lead.findUniqueOrThrow({ where: { id }, include: { owner: ownerSelect, company: companySelect } });
    });
  }

  // ---------- business rules ----------

  /**
   * Decide who owns the lead after a create/update.
   *  - Rep: always themselves. Sending someone else's id is a 403.
   *  - Admin: the given user (must exist and be ACTIVE, unless it is the current owner again), or `current` if not provided.
   * `undefined` in the dto means "not sent", `null` means "unassign" (admin only).
   */
  async resolveOwner(
    requested: string | null | undefined,
    user: Pick<AuthUser, 'id' | 'role'>,
    current: string | null,
  ): Promise<string | null> {
    if (user.role !== Role.ADMIN) {
      if (requested !== undefined && requested !== user.id) {
        throw new ForbiddenException('Only an admin can assign a lead to another user');
      }
      // New leads belong to the rep; existing ones keep their owner (which is the rep)
      return current ?? user.id;
    }
    if (requested === undefined) return current;
    if (requested === null) return null;
    if (requested === current) return current; // unchanged, so a since-deactivated owner does not block saving the lead
    const owner = await this.prisma.user.findUnique({ where: { id: requested } });
    if (!owner) throw new BadRequestException('Owner not found');
    if (!owner.isActive) throw new BadRequestException('Cannot assign a lead to an inactive user');
    return owner.id;
  }

  /**
   * companyId / contactId must point at real, non-archived rows, otherwise a clear 400 (not a DB error).
   * `current` is the lead's existing links on update: re-sending a link that did not change is always fine.
   */
  private assertLinksExist(
    dto: { companyId?: string | null; contactId?: string | null },
    current: { companyId: string | null; contactId: string | null } = { companyId: null, contactId: null },
  ) {
    return assertLinksUsable(this.prisma, dto, current);
  }
}
