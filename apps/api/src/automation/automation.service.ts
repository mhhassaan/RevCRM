import { Injectable, Logger } from '@nestjs/common';
import { ActivityType, DealStage, LeadStatus, Prisma, TaskSource } from '@prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  AUTOMATION_RULES, dueDateIn, effectiveSettings, RULE_DEAL_PROPOSAL_FOLLOW_UP, RULE_DEAL_WON_KICKOFF,
  RULE_LEAD_CREATED_FIRST_CONTACT, RULE_LEAD_QUALIFIED_FOLLOW_UP, RuleKey,
} from './automation-rules';

export { RULE_LEAD_QUALIFIED_FOLLOW_UP, RULE_LEAD_CREATED_FIRST_CONTACT, RULE_DEAL_PROPOSAL_FOLLOW_UP, RULE_DEAL_WON_KICKOFF };

type LeadRef = { id: string; name: string; ownerId: string | null };
type DealRef = { id: string; title: string; ownerId: string; leadId: string };

export interface LeadStatusChange {
  lead: LeadRef;
  /** null when the lead was just created. */
  previousStatus: LeadStatus | null;
  newStatus: LeadStatus;
  /** The signed-in user; becomes the assignee if the lead has no owner. */
  actorId: string;
}

export interface DealStageChange {
  deal: DealRef;
  /** null when the deal was just created. */
  previousStage: DealStage | null;
  newStage: DealStage;
  actorId: string;
}

/** What a rule needs to turn an event into a task. */
interface TaskSpec {
  title: string;
  description: string;
  assigneeId: string;
  leadId?: string;
  dealId?: string;
}

/**
 * Automation: four built-in rules, each switchable and tunable (AutomationRule table).
 *   LEAD_CREATED_FIRST_CONTACT  lead created                 -> "First contact" task
 *   LEAD_QUALIFIED_FOLLOW_UP    lead becomes Qualified       -> follow-up task
 *   DEAL_PROPOSAL_FOLLOW_UP     deal moves to Proposal       -> follow-up task
 *   DEAL_WON_KICKOFF            deal moves to Won            -> kick-off task + lead set to Converted
 *
 * Semantics: every rule fires ONCE PER ENTITY, the first time the event happens. Moving a lead
 * away from Qualified and back later does not create another task. A disabled rule does nothing
 * and records nothing, so it is not "used up": it fires on the next new event after being enabled
 * again. Turning a rule on never back-fills past events.
 */
@Injectable()
export class AutomationService {
  private readonly logger = new Logger(AutomationService.name);

  constructor(private prisma: PrismaService, private notifications: NotificationsService) {}

  // ---------- events (called by Leads/Deals services INSIDE their transaction) ----------

  /** A lead was just created. Returns true if a task was created. */
  async onLeadCreated(tx: Prisma.TransactionClient, lead: LeadRef, actorId: string): Promise<boolean> {
    return !!(await this.fireOnce(tx, RULE_LEAD_CREATED_FIRST_CONTACT, lead.id, () => ({
      title: `First contact: ${lead.name}`,
      description: 'Created automatically because this lead was created.',
      assigneeId: lead.ownerId ?? actorId,
      leadId: lead.id,
    }), actorId));
  }

  /** A lead was created or its status changed. Returns true if a task was created. */
  async onLeadStatusChanged(tx: Prisma.TransactionClient, change: LeadStatusChange): Promise<boolean> {
    // Only the transition INTO Qualified counts (not "already Qualified", not other statuses)
    if (change.newStatus !== LeadStatus.QUALIFIED || change.previousStatus === LeadStatus.QUALIFIED) return false;
    return this.qualifiedFollowUp(tx, change.lead, change.actorId);
  }

  /** A deal was created (previousStage null) or moved to another stage. Returns true if a task was created. */
  async onDealStageChanged(tx: Prisma.TransactionClient, change: DealStageChange): Promise<boolean> {
    const { deal, previousStage, newStage, actorId } = change;
    if (newStage === previousStage) return false;
    if (newStage === DealStage.PROPOSAL) {
      return !!(await this.fireOnce(tx, RULE_DEAL_PROPOSAL_FOLLOW_UP, deal.id, () => ({
        title: `Follow up on proposal: ${deal.title}`,
        description: 'Created automatically because this deal moved to Proposal.',
        assigneeId: deal.ownerId,
        dealId: deal.id,
      }), actorId));
    }
    if (newStage === DealStage.WON) return this.kickOff(tx, deal, actorId);
    return false;
  }

  /**
   * Replay the "lead qualified" event for a lead (used by tests to prove idempotency,
   * and handy for manual re-processing). Safe to call any number of times.
   */
  async processLeadQualified(leadId: string, actorId: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const lead = await tx.lead.findUniqueOrThrow({ where: { id: leadId }, select: { id: true, name: true, ownerId: true } });
      return this.qualifiedFollowUp(tx, lead, actorId);
    });
  }

  // ---------- the rules ----------

  private async qualifiedFollowUp(tx: Prisma.TransactionClient, lead: LeadRef, actorId: string): Promise<boolean> {
    return !!(await this.fireOnce(tx, RULE_LEAD_QUALIFIED_FOLLOW_UP, lead.id, () => ({
      title: `Follow up with qualified lead: ${lead.name}`,
      description: 'Created automatically because this lead was marked as Qualified.',
      assigneeId: lead.ownerId ?? actorId,
      leadId: lead.id,
    }), actorId));
  }

  /**
   * Deal won: kick-off task, and the deal's lead becomes Converted (unless it already is, or is
   * archived). The status is written directly, NOT through onLeadStatusChanged, so converting a lead
   * can never trigger the lead rules. Runs in the caller's transaction, once per deal.
   */
  private async kickOff(tx: Prisma.TransactionClient, deal: DealRef, actorId: string): Promise<boolean> {
    const task = await this.fireOnce(tx, RULE_DEAL_WON_KICKOFF, deal.id, () => ({
      title: `Kick-off: ${deal.title}`,
      description: 'Created automatically because this deal was won.',
      assigneeId: deal.ownerId,
      dealId: deal.id,
    }), actorId);
    if (!task) return false;

    const lead = await tx.lead.findUnique({ where: { id: deal.leadId }, select: { id: true, status: true, archivedAt: true } });
    if (lead && !lead.archivedAt && lead.status !== LeadStatus.CONVERTED) {
      await tx.lead.update({ where: { id: lead.id }, data: { status: LeadStatus.CONVERTED } });
      await tx.activity.create({
        data: {
          type: ActivityType.NOTE,
          body: `Status set to Converted because deal ${deal.title} was won`.slice(0, 5000),
          leadId: lead.id,
          authorId: actorId,
        },
      });
    }
    return true;
  }

  // ---------- shared machinery ----------

  /**
   * Run one rule for one entity, at most once ever. Returns the created task, or null when the rule
   * is disabled or already ran for this entity.
   *
   * Order matters:
   *  1. Read the rule's settings in the caller's transaction. Disabled -> return BEFORE touching
   *     AutomationRun, so a disabled rule leaves no trace and is not used up.
   *  2. Idempotency: AutomationRun has a UNIQUE (rule, entityId). We insert the run row FIRST with
   *     createMany({ skipDuplicates: true }) = INSERT ... ON CONFLICT DO NOTHING. A plain insert that
   *     hit the unique constraint would make Postgres abort the whole transaction (including the
   *     caller's lead/deal change); ON CONFLICT DO NOTHING does not. count === 0 means "already
   *     processed". count === 1 means we won the race, so we are the only one allowed to create the
   *     task (two concurrent requests cannot both get count === 1).
   */
  private async fireOnce(
    tx: Prisma.TransactionClient,
    rule: RuleKey,
    entityId: string,
    spec: (dueInDays: number) => TaskSpec,
    actorId: string,
  ) {
    const row = await tx.automationRule.findUnique({ where: { key: rule } });
    const settings = effectiveSettings(rule, row);
    if (!settings.enabled) return null;

    const { count } = await tx.automationRun.createMany({ data: [{ rule, entityId }], skipDuplicates: true });
    if (count === 0) {
      this.logger.log(`Rule ${rule} already ran for ${entityId}; skipping`);
      return null;
    }

    const task = await tx.task.create({
      data: {
        ...spec(settings.dueInDays),
        dueDate: dueDateIn(settings.dueInDays),
        createdById: null, // null = not created by a person
        source: TaskSource.AUTOMATION,
      },
    });
    await tx.automationRun.update({ where: { rule_entityId: { rule, entityId } }, data: { taskId: task.id } });
    // Only reached when this run inserted the task, so one notification per automation run
    await this.notifications.automationTaskCreated(tx, task, actorId, AUTOMATION_RULES[rule].notificationBody);
    return task;
  }
}
