import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Role, TaskStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { pageArgs, paginated } from '../common/dto/pagination.dto';
import { ownerScope } from '../common/utils/ownership';
import { resolveAssignedUser } from '../common/utils/assignment';
import { LeadsService } from '../leads/leads.service';
import { DealsService } from '../deals/deals.service';
import { CreateTaskDto } from './dto/create-task.dto';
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

@Injectable()
export class TasksService {
  constructor(private prisma: PrismaService, private leads: LeadsService, private deals: DealsService) {}

  async list(q: ListTasksDto, user: AuthUser) {
    const now = new Date(); // one "now" for both the filter and isOverdue
    const isAdmin = user.role === Role.ADMIN;
    const where: Prisma.TaskWhereInput = {
      ...ownerScope(user, 'assigneeId'), // rep: only tasks assigned to me
      ...(isAdmin && q.assigneeId && { assigneeId: q.assigneeId }),
      ...(q.leadId && { leadId: q.leadId }),
      ...(q.dealId && { dealId: q.dealId }),
      ...(q.contactId && { contactId: q.contactId }),
      // The view wins over `status`: upcoming/overdue only make sense for open tasks
      ...(q.view === 'upcoming' ? { status: TaskStatus.PENDING, dueDate: { gte: now } }
        : q.view === 'overdue' ? { status: TaskStatus.PENDING, dueDate: { lt: now } }
        : q.status && { status: q.status }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.task.findMany({
        where, include,
        orderBy: [{ [q.sortBy]: q.sortOrder }, { id: 'asc' }],
        ...pageArgs(q),
      }),
      this.prisma.task.count({ where }),
    ]);
    return paginated(rows.map((r) => presentTask(r, now)), total, q.page, q.pageSize);
  }

  async create(dto: CreateTaskDto, user: AuthUser) {
    if (!dto.leadId && !dto.dealId && !dto.contactId) {
      throw new BadRequestException('A task must be linked to a lead, a deal or a contact');
    }
    // Linked lead / deal must be visible to the user (others' records => 404)
    const [, , contact] = await Promise.all([
      dto.leadId ? this.leads.findAccessibleOrThrow(dto.leadId, user) : null,
      dto.dealId ? this.deals.findAccessibleOrThrow(dto.dealId, user) : null,
      dto.contactId ? this.prisma.contact.findUnique({ where: { id: dto.contactId } }) : true,
    ]);
    if (!contact) throw new BadRequestException('Contact not found');
    const assigneeId = await resolveAssignedUser(this.prisma, dto.assigneeId, user, undefined, 'task');

    const task = await this.prisma.task.create({
      data: {
        title: dto.title, description: dto.description, dueDate: new Date(dto.dueDate),
        assigneeId, createdById: user.id,
        leadId: dto.leadId, dealId: dto.dealId, contactId: dto.contactId,
      },
      include,
    });
    return presentTask(task);
  }

  async update(id: string, dto: UpdateTaskDto, user: AuthUser) {
    // A rep can only touch tasks assigned to them; anything else is a 404
    const existing = await this.prisma.task.findFirst({ where: { id, ...ownerScope(user, 'assigneeId') } });
    if (!existing) throw new NotFoundException('Task not found');
    const assigneeId = await resolveAssignedUser(this.prisma, dto.assigneeId, user, existing.assigneeId, 'task');

    const task = await this.prisma.task.update({
      where: { id },
      data: {
        title: dto.title, description: dto.description, assigneeId,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
        status: dto.status,
        completedAt: completedAtFor(existing, dto.status, new Date()),
      },
      include,
    });
    return presentTask(task);
  }
}
