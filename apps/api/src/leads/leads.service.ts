import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AutomationService } from '../automation/automation.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { pageArgs, paginated } from '../common/dto/pagination.dto';
import { ownerScope } from '../common/utils/ownership';
import { withNumericValue } from '../common/utils/decimal';
import { CreateLeadDto } from './dto/create-lead.dto';
import { ListLeadsDto } from './dto/list-leads.dto';
import { UpdateLeadDto } from './dto/update-lead.dto';

/** Small related-record selects used by list and detail. */
const ownerSelect = { select: { id: true, name: true } } as const;
const companySelect = { select: { id: true, name: true } } as const;

@Injectable()
export class LeadsService {
  constructor(private prisma: PrismaService, private automation: AutomationService) {}

  // ---------- reads ----------

  async list(q: ListLeadsDto, user: AuthUser) {
    const isAdmin = user.role === Role.ADMIN;
    const where: Prisma.LeadWhereInput = {
      ...ownerScope(user), // rep: ownerId = me, always
      // Only admins may filter by owner; for reps the param is ignored (scope above already wins)
      ...(isAdmin && q.ownerId && { ownerId: q.ownerId }),
      ...(q.includeArchived ? {} : { archivedAt: null }),
      ...(q.status && { status: q.status }),
      ...(q.source && { source: q.source }),
      ...(q.priority && { priority: q.priority }),
      ...(q.search?.trim() && {
        OR: [
          { name: { contains: q.search.trim(), mode: 'insensitive' } },
          { email: { contains: q.search.trim(), mode: 'insensitive' } },
        ],
      }),
    };
    // Read-only page + count needs no transaction; Promise.all sends both queries at once
    // instead of BEGIN / q1 / q2 / COMMIT (4 sequential round trips).
    const [rows, total] = await Promise.all([
      this.prisma.lead.findMany({
        where,
        include: { owner: ownerSelect, company: companySelect },
        // `id` as tie-breaker keeps pages stable when many rows share the sort value
        orderBy: [{ [q.sortBy]: q.sortOrder }, { id: 'asc' }],
        ...pageArgs(q),
      }),
      this.prisma.lead.count({ where }),
    ]);
    return paginated(rows, total, q.page, q.pageSize);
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
          select: { id: true, title: true, stage: true, value: true, ownerId: true },
          orderBy: { createdAt: 'desc' },
        },
        activities: { orderBy: { createdAt: 'desc' }, include: { author: ownerSelect } },
        tasks: { orderBy: { dueDate: 'asc' }, include: { assignee: ownerSelect } },
      },
    });
    if (!lead) throw new NotFoundException('Lead not found');
    return { ...lead, deals: lead.deals.map(withNumericValue) };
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
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.lead.create({
        data: {
          name: dto.name, email: dto.email, phone: dto.phone, companyName: dto.companyName,
          companyId: dto.companyId, contactId: dto.contactId, source: dto.source,
          status: dto.status, priority: dto.priority, notes: dto.notes, ownerId,
        },
        include: { owner: ownerSelect, company: companySelect },
      });
      await this.automation.onLeadStatusChanged(tx, {
        lead: created, previousStatus: null, newStatus: created.status, actorId: user.id,
      });
      return created;
    });
  }

  async update(id: string, dto: UpdateLeadDto, user: AuthUser) {
    const existing = await this.findAccessibleOrThrow(id, user);
    const [ownerId] = await Promise.all([this.resolveOwner(dto.ownerId, user, existing.ownerId), this.assertLinksExist(dto)]);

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
        // Automation runs inside this transaction (QUALIFIED => one follow-up task per lead)
        await this.automation.onLeadStatusChanged(tx, {
          lead: updated, previousStatus: existing.status, newStatus: statusChangedTo, actorId: user.id,
        });
      }
      return updated;
    });
  }

  archive(id: string, user: AuthUser) {
    return this.setArchived(id, user, new Date());
  }

  restore(id: string, user: AuthUser) {
    return this.setArchived(id, user, null);
  }

  private async setArchived(id: string, user: AuthUser, archivedAt: Date | null) {
    await this.findAccessibleOrThrow(id, user);
    return this.prisma.lead.update({
      where: { id },
      data: { archivedAt },
      include: { owner: ownerSelect, company: companySelect },
    });
  }

  // ---------- business rules ----------

  /**
   * Decide who owns the lead after a create/update.
   *  - Rep: always themselves. Sending someone else's id is a 403.
   *  - Admin: the given user (must exist and be ACTIVE), or `current` if not provided.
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
    const owner = await this.prisma.user.findUnique({ where: { id: requested } });
    if (!owner) throw new BadRequestException('Owner not found');
    if (!owner.isActive) throw new BadRequestException('Cannot assign a lead to an inactive user');
    return owner.id;
  }

  /** companyId / contactId must point at real rows, otherwise a clear 400 (not a DB error). */
  private async assertLinksExist(dto: { companyId?: string | null; contactId?: string | null }) {
    const [company, contact] = await Promise.all([
      dto.companyId ? this.prisma.company.findUnique({ where: { id: dto.companyId } }) : true,
      dto.contactId ? this.prisma.contact.findUnique({ where: { id: dto.contactId } }) : true,
    ]);
    if (!company) throw new BadRequestException('Company not found');
    if (!contact) throw new BadRequestException('Contact not found');
  }
}
