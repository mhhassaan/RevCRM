import { Injectable, Logger } from '@nestjs/common';
import { LeadStatus, Prisma, TaskSource } from '@prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

export const RULE_LEAD_QUALIFIED_FOLLOW_UP = 'LEAD_QUALIFIED_FOLLOW_UP';
const FOLLOW_UP_DAYS = 2;

export interface LeadStatusChange {
  lead: { id: string; name: string; ownerId: string | null };
  /** null when the lead was just created. */
  previousStatus: LeadStatus | null;
  newStatus: LeadStatus;
  /** The signed-in user; becomes the assignee if the lead has no owner. */
  actorId: string;
}

/**
 * Automation rules. Currently one rule, LEAD_QUALIFIED_FOLLOW_UP:
 *   "when a lead becomes QUALIFIED, create a follow-up task".
 *
 * Semantics: the rule fires ONCE PER LEAD, the first time it becomes Qualified.
 * Moving it away and back to Qualified later does not create another task.
 */
@Injectable()
export class AutomationService {
  private readonly logger = new Logger(AutomationService.name);

  constructor(private prisma: PrismaService, private notifications: NotificationsService) {}

  /**
   * Called by LeadsService inside the SAME transaction as the lead create/update,
   * so the status change and the task are saved together or not at all.
   * Returns true if a task was created.
   */
  async onLeadStatusChanged(tx: Prisma.TransactionClient, change: LeadStatusChange): Promise<boolean> {
    // Only the transition INTO Qualified counts (not "already Qualified", not other statuses)
    if (change.newStatus !== LeadStatus.QUALIFIED || change.previousStatus === LeadStatus.QUALIFIED) return false;
    return this.createFollowUpOnce(tx, change.lead, change.actorId);
  }

  /**
   * Replay the "lead qualified" event for a lead (used by tests to prove idempotency,
   * and handy for manual re-processing). Safe to call any number of times.
   */
  async processLeadQualified(leadId: string, actorId: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const lead = await tx.lead.findUniqueOrThrow({ where: { id: leadId }, select: { id: true, name: true, ownerId: true } });
      return this.createFollowUpOnce(tx, lead, actorId);
    });
  }

  /**
   * Idempotency: AutomationRun has a UNIQUE (rule, entityId). We insert the run row FIRST
   * with createMany({ skipDuplicates: true }) = INSERT ... ON CONFLICT DO NOTHING.
   * A plain insert that hit the unique constraint would make Postgres abort the whole
   * transaction (including the lead update); ON CONFLICT DO NOTHING does not.
   * count === 0 means "already processed" -> do nothing. count === 1 means we won the
   * race, so we are the only one allowed to create the task (two concurrent requests
   * cannot both get count === 1).
   */
  private async createFollowUpOnce(
    tx: Prisma.TransactionClient,
    lead: { id: string; name: string; ownerId: string | null },
    actorId: string,
  ): Promise<boolean> {
    const { count } = await tx.automationRun.createMany({
      data: [{ rule: RULE_LEAD_QUALIFIED_FOLLOW_UP, entityId: lead.id }],
      skipDuplicates: true,
    });
    if (count === 0) {
      this.logger.log(`Rule ${RULE_LEAD_QUALIFIED_FOLLOW_UP} already ran for lead ${lead.id}; skipping`);
      return false;
    }

    const task = await tx.task.create({
      data: {
        title: `Follow up with qualified lead: ${lead.name}`,
        description: 'Created automatically because this lead was marked as Qualified.',
        dueDate: new Date(Date.now() + FOLLOW_UP_DAYS * 86_400_000),
        assigneeId: lead.ownerId ?? actorId,
        createdById: null, // null = not created by a person
        source: TaskSource.AUTOMATION,
        leadId: lead.id,
      },
    });
    await tx.automationRun.update({
      where: { rule_entityId: { rule: RULE_LEAD_QUALIFIED_FOLLOW_UP, entityId: lead.id } },
      data: { taskId: task.id },
    });
    // Only reached when this run inserted the task, so one notification per automation run
    await this.notifications.automationTaskCreated(tx, task, actorId);
    return true;
  }
}
