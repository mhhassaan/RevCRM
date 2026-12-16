import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Role, TaskStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { pageArgs, paginated } from '../common/dto/pagination.dto';
import { ownerScope } from '../common/utils/ownership';
import { assertNotArchived } from '../common/utils/archived';
import { NOT_ON_ARCHIVED_RECORD } from '../common/utils/task-scope';
import { resolveAssignedUser } from '../common/utils/assignment';
import { LeadsService } from '../leads/leads.service';
import { DealsService } from '../deals/deals.service';
import { capRows, CsvExport, EXPORT_FETCH_ROWS, isoDate } from '../common/utils/csv-export';
import { CsvColumn, toCsv } from '../common/utils/csv';
import { TASK_STATUS_LABEL } from '../common/utils/labels';
import { CreateTaskDto } from './dto/create-task.dto';
import { ExportTasksDto } from './dto/export-tasks.dto';
import { ListTasksDto } from './dto/list-tasks.dto';
import { UpdateTaskDto } from './dto/update-task.dto';

const include = {
  assignee: { select: { id: true, name: true } },
  lead: { select: { id: true, name: true } },
  deal: { select: { id: true, title: true } },
  contact: { select: { id: true, firstName: true, lastName: true } },
} satisfies Prisma.TaskInclude;

type TaskRow = Prisma.TaskGetPayload<{ include: typeof include }>;

/**
 * Shape a task for the API: contact becomes {id, name} like lead, and `isOverdue`
 * is computed (never stored): a task is overdue only while it is still PENDING.
 */
export function presentTask(t: TaskRow, now = new Date()) {
  const { contact, ...rest } = t;
  return {
    ...rest,
    contact: contact ? { id: contact.id, name: `${contact.firstName} ${contact.lastName}` } : null,
    isOverdue: t.status === TaskStatus.PENDING && t.dueDate < now,
  };
}

/** completedAt follows status: set when entering COMPLETED, cleared when leaving, otherwise unchanged. */
export function completedAtFor(prev: { status: TaskStatus; completedAt: Date | null }, next: TaskStatus | undefined, now: Date) {
  if (next === undefined || next === prev.status) return prev.completedAt;
  return next === TaskStatus.COMPLETED ? now : null;
}

const TASK_CSV_COLUMNS: CsvColumn<ReturnType<typeof presentTask>>[] = [
  { header: 'Title', value: (t) => t.title },
  { header: 'Description', value: (t) => t.description },
  { header: 'Status', value: (t) => TASK_STATUS_LABEL[t.status] },
  { header: 'Due date', value: (t) => isoDate(t.dueDate) },
  { header: 'Overdue', value: (t) => (t.isOverdue ? 'Yes' : 'No') },
  { header: 'Assignee', value: (t) => t.assignee.name },
  { header: 'Lead', value: (t) => t.lead?.name },
  { header: 'Deal', value: (t) => t.deal?.title },
  { header: 'Contact', value: (t) => t.contact?.name },
  { header: 'Completed', value: (t) => isoDate(t.completedAt) },
  { header: 'Created', value: (t) => isoDate(t.createdAt) },
];

@Injectable()
export class TasksService {
  constructor(private prisma: PrismaService, private leads: LeadsService, private deals: DealsService, private notifications: NotificationsService) {}

  /**
   * THE filter -> WHERE rule for task lists (incl. the upcoming/overdue views). Shared by list()
   * and exportCsv(). `now` is passed in so the caller uses one clock for filter and `isOverdue`.
   */
  buildWhere(q: ExportTasksDto, user: Pick<AuthUser, 'id' | 'role'>, now: Date): Prisma.TaskWhereInput {
    const isAdmin = user.role === Role.ADMIN;
    return {
      ...ownerScope(user, 'assigneeId'), // rep: only tasks assigned to me
      ...(isAdmin && q.assigneeId && { assigneeId: q.assigneeId }),
      ...(q.leadId && { leadId: q.leadId }),
      ...(q.dealId && { dealId: q.dealId }),
      ...(q.contactId && { contactId: q.contactId }),
      // The view wins over `status`: upcoming/overdue/open only make sense for pending tasks, and
      // leave out tasks on archived leads and deals (All and the status filters still show them)
      ...(q.view === 'upcoming' ? { status: TaskStatus.PENDING, dueDate: { gte: now }, ...NOT_ON_ARCHIVED_RECORD }
        : q.view === 'overdue' ? { status: TaskStatus.PENDING, dueDate: { lt: now }, ...NOT_ON_ARCHIVED_RECORD }
        : q.view === 'open' ? { status: TaskStatus.PENDING, ...NOT_ON_ARCHIVED_RECORD }
        : q.status && { status: q.status }),
    };
  }

  private orderBy(q: ExportTasksDto): Prisma.TaskOrderByWithRelationInput[] {
    return [{ [q.sortBy]: q.sortOrder }, { id: 'asc' }];
  }

  async list(q: ListTasksDto, user: AuthUser) {
    const now = new Date(); // one "now" for both the filter and isOverdue
    const where = this.buildWhere(q, user, now);
    const [rows, total] = await Promise.all([
      this.prisma.task.findMany({
        where, include,
        orderBy: this.orderBy(q),
        ...pageArgs(q),
      }),
      this.prisma.task.count({ where }),
    ]);
    return paginated(rows.map((r) => presentTask(r, now)), total, q.page, q.pageSize);
  }

  /** CSV of the same rows as list() (all pages, capped). */
  async exportCsv(q: ExportTasksDto, user: AuthUser): Promise<CsvExport> {
    const now = new Date();
    const found = await this.prisma.task.findMany({
      where: this.buildWhere(q, user, now),
      include,
      orderBy: this.orderBy(q),
      take: EXPORT_FETCH_ROWS,
    });
    const { rows, truncated } = capRows(found);
    return { csv: toCsv(TASK_CSV_COLUMNS, rows.map((r) => presentTask(r, now))), truncated };
  }

  async create(dto: CreateTaskDto, user: AuthUser) {
    if (!dto.leadId && !dto.dealId && !dto.contactId) {
      throw new BadRequestException('A task must be linked to a lead, a deal or a contact');
    }
    // Linked lead / deal must be visible to the user (others' records => 404)
    const [lead, deal, contact] = await Promise.all([
      dto.leadId ? this.leads.findAccessibleOrThrow(dto.leadId, user) : null,
      dto.dealId ? this.deals.findAccessibleOrThrow(dto.dealId, user) : null,
      dto.contactId ? this.prisma.contact.findUnique({ where: { id: dto.contactId } }) : true,
    ]);
    if (!contact) throw new BadRequestException('Contact not found');
    // A task linked to both a lead and a deal must point at a deal of that lead
    if (lead && deal && deal.leadId !== lead.id) throw new BadRequestException('The deal does not belong to that lead.');
    // Archived records are read-only: no new work on them until they are restored
    assertNotArchived(lead, 'lead');
    assertNotArchived(deal, 'deal');
    if (contact !== true) assertNotArchived(contact, 'contact');
    const assigneeId = await resolveAssignedUser(this.prisma, dto.assigneeId, user, undefined, 'task');

    const task = await this.prisma.$transaction(async (tx) => {
      const created = await tx.task.create({
        data: {
          title: dto.title, description: dto.description, dueDate: new Date(dto.dueDate),
          assigneeId, createdById: user.id,
          leadId: dto.leadId, dealId: dto.dealId, contactId: dto.contactId,
        },
        include,
      });
      await this.notifications.taskAssigned(tx, created, user.id); // no-op when assigned to themselves
      return created;
    });
    return presentTask(task);
  }

  async update(id: string, dto: UpdateTaskDto, user: AuthUser) {
    // A rep can only touch tasks assigned to them; anything else is a 404
    const existing = await this.prisma.task.findFirst({ where: { id, ...ownerScope(user, 'assigneeId') } });
    if (!existing) throw new NotFoundException('Task not found');
    const assigneeId = await resolveAssignedUser(this.prisma, dto.assigneeId, user, existing.assigneeId, 'task');

    const task = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.task.update({
        where: { id },
        data: {
          title: dto.title, description: dto.description, assigneeId,
          dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
          status: dto.status,
          completedAt: completedAtFor(existing, dto.status, new Date()),
        },
        include,
      });
      if (assigneeId !== existing.assigneeId) await this.notifications.taskAssigned(tx, updated, user.id);
      return updated;
    });
    return presentTask(task);
  }
}
