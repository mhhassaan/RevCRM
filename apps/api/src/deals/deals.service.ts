import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ActivityType, Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { pageArgs, paginated } from '../common/dto/pagination.dto';
import { ownerScope } from '../common/utils/ownership';
import { withNumericValue } from '../common/utils/decimal';
import { resolveAssignedUser } from '../common/utils/assignment';
import { LeadsService } from '../leads/leads.service';
import { computeStageChange } from './deal-stage.rules';
import { ChangeStageDto } from './dto/change-stage.dto';
import { CreateDealDto } from './dto/create-deal.dto';
import { ListDealsDto } from './dto/list-deals.dto';
import { UpdateDealDto } from './dto/update-deal.dto';

const nameSelect = { select: { id: true, name: true } } as const;

/** What list rows and write responses include. */
const rowInclude = {
  lead: nameSelect,
  company: nameSelect,
  owner: nameSelect,
} satisfies Prisma.DealInclude;

@Injectable()
export class DealsService {
  constructor(private prisma: PrismaService, private leads: LeadsService) {}

  // ---------- reads ----------

  async list(q: ListDealsDto, user: AuthUser) {
    const isAdmin = user.role === Role.ADMIN;
    const search = q.search?.trim();
    const where: Prisma.DealWhereInput = {
      ...ownerScope(user), // rep: ownerId = me, always
      ...(isAdmin && q.ownerId && { ownerId: q.ownerId }), // ignored for reps
      ...(q.includeArchived ? {} : { archivedAt: null }),
      ...(q.stage && { stage: q.stage }),
      ...(q.leadId && { leadId: q.leadId }),
      ...(q.companyId && { companyId: q.companyId }),
      ...(search && { title: { contains: search, mode: 'insensitive' } }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.deal.findMany({
        where,
        include: rowInclude,
        orderBy: [{ [q.sortBy]: q.sortOrder }, { id: 'asc' }], // id = stable paging
        ...pageArgs(q),
      }),
      this.prisma.deal.count({ where }),
    ]);
    return paginated(rows.map(withNumericValue), total, q.page, q.pageSize);
  }

  async get(id: string, user: AuthUser) {
    await this.findAccessibleOrThrow(id, user);
    const deal = await this.prisma.deal.findUniqueOrThrow({
      where: { id },
      include: {
        ...rowInclude,
        contact: { select: { id: true, firstName: true, lastName: true, email: true } },
        history: { orderBy: { changedAt: 'desc' }, include: { changedBy: nameSelect } },
        activities: { orderBy: { createdAt: 'desc' }, include: { author: nameSelect } },
        tasks: { orderBy: { dueDate: 'asc' }, include: { assignee: nameSelect } },
      },
    });
    return withNumericValue(deal);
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
    if (lead.archivedAt) throw new BadRequestException('Cannot create a deal on an archived lead');
    const companyId = dto.companyId === undefined ? lead.companyId : dto.companyId;
    const contactId = dto.contactId === undefined ? lead.contactId : dto.contactId;
    await this.assertLinksExist(companyId, contactId);
    // Admin default: the lead's owner (or the admin if the lead is unowned)
    const ownerId = await resolveAssignedUser(this.prisma, dto.ownerId, user, lead.ownerId, 'deal');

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
      return deal;
    });
    return withNumericValue(created);
  }

  async update(id: string, dto: UpdateDealDto, user: AuthUser) {
    const existing = await this.findAccessibleOrThrow(id, user);
    const ownerId = await resolveAssignedUser(this.prisma, dto.ownerId, user, existing.ownerId, 'deal');
    await this.assertLinksExist(dto.companyId, dto.contactId);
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

  /** Stage + closedAt + history row (+ optional note) all in ONE transaction. */
  async changeStage(id: string, dto: ChangeStageDto, user: AuthUser) {
    const deal = await this.findAccessibleOrThrow(id, user);
    const { closedAt } = computeStageChange(deal.stage, dto.stage, new Date());

    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.deal.update({ where: { id }, data: { stage: dto.stage, closedAt }, include: rowInclude });
      await tx.dealStageHistory.create({
        data: { dealId: id, fromStage: deal.stage, toStage: dto.stage, changedById: user.id },
      });
      if (dto.note) {
        await tx.activity.create({
          data: {
            type: ActivityType.NOTE,
            body: `Stage changed from ${deal.stage} to ${dto.stage}: ${dto.note}`.slice(0, 5000),
            dealId: id,
            authorId: user.id,
          },
        });
      }
      return result;
    });
    return withNumericValue(updated);
  }

  archive(id: string, user: AuthUser) {
    return this.setArchived(id, user, new Date());
  }

  restore(id: string, user: AuthUser) {
    return this.setArchived(id, user, null);
  }

  private async setArchived(id: string, user: AuthUser, archivedAt: Date | null) {
    await this.findAccessibleOrThrow(id, user);
    const deal = await this.prisma.deal.update({ where: { id }, data: { archivedAt }, include: rowInclude });
    return withNumericValue(deal);
  }

  /** companyId / contactId must point at real rows, otherwise a clear 400 (not a DB error). */
  private async assertLinksExist(companyId?: string | null, contactId?: string | null) {
    if (companyId && !(await this.prisma.company.findUnique({ where: { id: companyId } }))) {
      throw new BadRequestException('Company not found');
    }
    if (contactId && !(await this.prisma.contact.findUnique({ where: { id: contactId } }))) {
      throw new BadRequestException('Contact not found');
    }
  }
}
