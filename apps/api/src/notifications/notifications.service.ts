import { Injectable, NotFoundException } from '@nestjs/common';
import { DealStage, NotificationType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { pageArgs, paginated } from '../common/dto/pagination.dto';
import { STAGE_LABEL } from '../common/utils/labels';
import { ListNotificationsDto } from './dto/list-notifications.dto';

export interface NewNotification {
  recipientId: string | null | undefined;
  /** Who caused it. The actor is never notified about their own action. */
  actorId: string | null;
  type: NotificationType;
  title: string;
  body?: string;
  leadId?: string;
  dealId?: string;
  taskId?: string;
}

/** Who should hear about a change: someone who exists and is not the person who made it. */
export function shouldNotify(recipientId: string | null | undefined, actorId: string | null): recipientId is string {
  return !!recipientId && recipientId !== actorId;
}

/** "Includes 2 open deals and 1 open task." (undefined when nothing moved) */
export function movedWorkText({ deals = 0, tasks = 0 }: { deals?: number; tasks?: number }): string | undefined {
  const parts = [
    deals > 0 && `${deals} open ${deals === 1 ? 'deal' : 'deals'}`,
    tasks > 0 && `${tasks} open ${tasks === 1 ? 'task' : 'tasks'}`,
  ].filter(Boolean);
  return parts.length ? `Includes ${parts.join(' and ')}.` : undefined;
}

const include = { actor: { select: { id: true, name: true } } } satisfies Prisma.NotificationInclude;

/**
 * In-app notifications. The create methods take the caller's transaction client, so a
 * notification is saved together with the change that caused it (or not at all).
 */
@Injectable()
export class NotificationsService {
  constructor(private prisma: PrismaService) {}

  // ---------- creating (called from other services, inside their transaction) ----------

  /** Returns true if a notification was written (false when the recipient is the actor or missing). */
  async notify(tx: Prisma.TransactionClient, n: NewNotification): Promise<boolean> {
    if (!shouldNotify(n.recipientId, n.actorId)) return false;
    await tx.notification.create({
      data: {
        userId: n.recipientId, actorId: n.actorId, type: n.type, title: n.title, body: n.body,
        leadId: n.leadId, dealId: n.dealId, taskId: n.taskId,
      },
    });
    return true;
  }

  /** `moved` = the open deals and open automatic tasks that moved to the new owner together with the lead. */
  leadAssigned(
    tx: Prisma.TransactionClient,
    lead: { id: string; name: string; ownerId: string | null },
    actorId: string,
    moved: { deals?: number; tasks?: number } = {},
  ) {
    return this.notify(tx, {
      recipientId: lead.ownerId, actorId, type: NotificationType.LEAD_ASSIGNED,
      title: `Lead assigned to you: ${lead.name}`,
      body: movedWorkText(moved),
      leadId: lead.id,
    });
  }

  taskAssigned(tx: Prisma.TransactionClient, task: { id: string; title: string; assigneeId: string }, actorId: string) {
    return this.notify(tx, {
      recipientId: task.assigneeId, actorId, type: NotificationType.TASK_ASSIGNED,
      title: `Task assigned to you: ${task.title}`, taskId: task.id,
    });
  }

  dealStageChanged(
    tx: Prisma.TransactionClient,
    deal: { id: string; title: string; ownerId: string },
    from: DealStage, to: DealStage, actorId: string,
  ) {
    return this.notify(tx, {
      recipientId: deal.ownerId, actorId, type: NotificationType.DEAL_STAGE_CHANGED,
      title: `${deal.title} moved from ${STAGE_LABEL[from]} to ${STAGE_LABEL[to]}`, dealId: deal.id,
    });
  }

  automationTaskCreated(
    tx: Prisma.TransactionClient,
    task: { id: string; title: string; assigneeId: string; leadId: string | null; dealId: string | null },
    actorId: string,
    body: string,
  ) {
    return this.notify(tx, {
      recipientId: task.assigneeId, actorId, type: NotificationType.AUTOMATION_TASK_CREATED,
      title: task.title, body, leadId: task.leadId ?? undefined, dealId: task.dealId ?? undefined, taskId: task.id,
    });
  }

  // ---------- reading (own notifications only) ----------

  async list(q: ListNotificationsDto, userId: string) {
    const where: Prisma.NotificationWhereInput = { userId, ...(q.unreadOnly && { readAt: null }) };
    const [rows, total] = await Promise.all([
      this.prisma.notification.findMany({
        where, include, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], ...pageArgs(q),
      }),
      this.prisma.notification.count({ where }),
    ]);
    return paginated(rows, total, q.page, q.pageSize);
  }

  async unreadCount(userId: string) {
    return { count: await this.prisma.notification.count({ where: { userId, readAt: null } }) };
  }

  /** Someone else's notification is a 404. Marking an already-read one read keeps its first readAt. */
  async markRead(id: string, userId: string) {
    const existing = await this.prisma.notification.findFirst({ where: { id, userId } });
    if (!existing) throw new NotFoundException('Notification not found');
    if (existing.readAt) return this.prisma.notification.findUniqueOrThrow({ where: { id }, include });
    return this.prisma.notification.update({ where: { id }, data: { readAt: new Date() }, include });
  }

  async markAllRead(userId: string) {
    const { count } = await this.prisma.notification.updateMany({
      where: { userId, readAt: null }, data: { readAt: new Date() },
    });
    return { updated: count };
  }
}
