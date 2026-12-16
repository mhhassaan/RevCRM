import { DealStage, LeadStatus, TaskSource } from '@prisma/client';
import { AutomationService } from './automation.service';

const lead: { id: string; name: string; ownerId: string | null } = { id: 'l1', name: 'Acme Corp', ownerId: 'owner-1' };
const deal = { id: 'd1', title: 'Big Deal', ownerId: 'dealowner-1' };
const daysUntil = (d: Date) => (d.getTime() - Date.now()) / 86_400_000;

describe('AutomationService', () => {
  let tx: any;
  let notifications: any;
  let service: AutomationService;

  beforeEach(() => {
    tx = {
      automationRule: { findUnique: jest.fn().mockResolvedValue(null) }, // missing row = code default
      automationRun: { createMany: jest.fn().mockResolvedValue({ count: 1 }), update: jest.fn() },
      task: { create: jest.fn().mockResolvedValue({ id: 't1' }) },
      lead: { findUnique: jest.fn().mockResolvedValue({ id: 'l1', status: LeadStatus.QUALIFIED, archivedAt: null }), update: jest.fn() },
      activity: { create: jest.fn() },
      user: { findUnique: jest.fn().mockResolvedValue({ isActive: true }) },
    };
    notifications = { automationTaskCreated: jest.fn().mockResolvedValue(true) };
    service = new AutomationService({} as any, notifications);
  });

  const change = (previousStatus: LeadStatus | null, newStatus: LeadStatus, l = lead) =>
    service.onLeadStatusChanged(tx, { lead: l, previousStatus, newStatus, actorId: 'actor-1' });
  const stage = (previousStage: DealStage | null, newStage: DealStage) =>
    service.onDealStageChanged(tx, { deal, previousStage, newStage, actorId: 'actor-1' });

  describe('LEAD_QUALIFIED_FOLLOW_UP', () => {
    it('creates an automation task when a lead becomes QUALIFIED', async () => {
      expect(await change(LeadStatus.CONTACTED, LeadStatus.QUALIFIED)).toBe(true);
      const data = tx.task.create.mock.calls[0][0].data;
      expect(data).toMatchObject({
        title: 'Follow up with qualified lead: Acme Corp', source: TaskSource.AUTOMATION,
        assigneeId: 'owner-1', createdById: null, leadId: 'l1',
      });
      expect(daysUntil(data.dueDate)).toBeCloseTo(2, 2);
      expect(tx.automationRun.createMany.mock.calls[0][0].data).toEqual([{ rule: 'LEAD_QUALIFIED_FOLLOW_UP', entityId: 'l1' }]);
      expect(tx.automationRun.update.mock.calls[0][0].data).toEqual({ taskId: 't1' });
    });

    it('notifies once, with the created task, the acting user and a reason, only when it inserted the task', async () => {
      await change(LeadStatus.CONTACTED, LeadStatus.QUALIFIED);
      expect(notifications.automationTaskCreated).toHaveBeenCalledTimes(1);
      expect(notifications.automationTaskCreated).toHaveBeenCalledWith(tx, { id: 't1' }, 'actor-1', 'Created automatically when the lead was qualified.');
      notifications.automationTaskCreated.mockClear();
      tx.automationRun.createMany.mockResolvedValue({ count: 0 }); // already ran
      await change(LeadStatus.CONTACTED, LeadStatus.QUALIFIED);
      expect(notifications.automationTaskCreated).not.toHaveBeenCalled();
    });

    it('also fires for a lead created as QUALIFIED (no previous status)', async () => {
      expect(await change(null, LeadStatus.QUALIFIED)).toBe(true);
    });

    it('assigns to the acting user when the lead owner is inactive', async () => {
      tx.user.findUnique.mockResolvedValue({ isActive: false });
      await change(LeadStatus.NEW, LeadStatus.QUALIFIED);
      expect(tx.user.findUnique).toHaveBeenCalledWith({ where: { id: 'owner-1' }, select: { isActive: true } });
      expect(tx.task.create.mock.calls[0][0].data.assigneeId).toBe('actor-1');
      expect(notifications.automationTaskCreated.mock.calls[0][1]).toEqual({ id: 't1' });
    });

    it('assigns to the acting user when the lead has no owner', async () => {
      await change(LeadStatus.NEW, LeadStatus.QUALIFIED, { ...lead, ownerId: null });
      expect(tx.task.create.mock.calls[0][0].data.assigneeId).toBe('actor-1');
    });

    it.each([LeadStatus.NEW, LeadStatus.CONTACTED, LeadStatus.CONVERTED, LeadStatus.LOST])(
      'does nothing when the new status is %s', async (status) => {
        expect(await change(LeadStatus.QUALIFIED, status)).toBe(false);
        expect(tx.automationRun.createMany).not.toHaveBeenCalled();
      });

    it('does nothing when the lead was already QUALIFIED', async () => {
      expect(await change(LeadStatus.QUALIFIED, LeadStatus.QUALIFIED)).toBe(false);
      expect(tx.task.create).not.toHaveBeenCalled();
    });

    it('creates no second task when the run row already exists (duplicate event)', async () => {
      tx.automationRun.createMany.mockResolvedValue({ count: 0 });
      expect(await change(LeadStatus.NEW, LeadStatus.QUALIFIED)).toBe(false);
      expect(tx.automationRun.createMany.mock.calls[0][0].skipDuplicates).toBe(true);
      expect(tx.task.create).not.toHaveBeenCalled();
    });
  });

  describe('settings', () => {
    it('a disabled rule writes no run row and no task', async () => {
      tx.automationRule.findUnique.mockResolvedValue({ key: 'LEAD_QUALIFIED_FOLLOW_UP', enabled: false, dueInDays: 2 });
      expect(await change(LeadStatus.NEW, LeadStatus.QUALIFIED)).toBe(false);
      expect(tx.automationRun.createMany).not.toHaveBeenCalled();
      expect(tx.task.create).not.toHaveBeenCalled();
      expect(notifications.automationTaskCreated).not.toHaveBeenCalled();
    });

    it('uses the configured days', async () => {
      tx.automationRule.findUnique.mockResolvedValue({ key: 'LEAD_QUALIFIED_FOLLOW_UP', enabled: true, dueInDays: 7 });
      await change(LeadStatus.NEW, LeadStatus.QUALIFIED);
      expect(daysUntil(tx.task.create.mock.calls[0][0].data.dueDate)).toBeCloseTo(7, 2);
    });
  });

  describe('LEAD_CREATED_FIRST_CONTACT', () => {
    it('creates a first-contact task due in 1 day for the owner', async () => {
      expect(await service.onLeadCreated(tx, lead, 'actor-1')).toBe(true);
      const data = tx.task.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ title: 'First contact: Acme Corp', source: TaskSource.AUTOMATION, assigneeId: 'owner-1', createdById: null, leadId: 'l1' });
      expect(daysUntil(data.dueDate)).toBeCloseTo(1, 2);
      expect(tx.automationRun.createMany.mock.calls[0][0].data[0].rule).toBe('LEAD_CREATED_FIRST_CONTACT');
    });

    it('falls back to the actor for an unowned lead, and is idempotent', async () => {
      await service.onLeadCreated(tx, { ...lead, ownerId: null }, 'actor-1');
      expect(tx.task.create.mock.calls[0][0].data.assigneeId).toBe('actor-1');
      tx.automationRun.createMany.mockResolvedValue({ count: 0 });
      expect(await service.onLeadCreated(tx, lead, 'actor-1')).toBe(false);
    });
  });

  describe('DEAL_PROPOSAL_FOLLOW_UP', () => {
    it('creates a deal-linked task due in 3 days when a deal moves into Proposal', async () => {
      expect(await stage(DealStage.IN_DISCUSSION, DealStage.PROPOSAL)).toBe(true);
      const data = tx.task.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ title: 'Follow up on proposal: Big Deal', dealId: 'd1', assigneeId: 'dealowner-1', source: TaskSource.AUTOMATION, createdById: null });
      expect(data.leadId).toBeUndefined();
      expect(daysUntil(data.dueDate)).toBeCloseTo(3, 2);
    });

    it('goes to the acting user when the deal owner is inactive, and skips the lookup when the actor owns the deal', async () => {
      tx.user.findUnique.mockResolvedValue({ isActive: false });
      await stage(DealStage.IN_DISCUSSION, DealStage.PROPOSAL);
      expect(tx.task.create.mock.calls[0][0].data.assigneeId).toBe('actor-1');

      tx.user.findUnique.mockClear();
      await service.onDealStageChanged(tx, { deal: { ...deal, id: 'd2', ownerId: 'actor-1' }, previousStage: null, newStage: DealStage.PROPOSAL, actorId: 'actor-1' });
      expect(tx.user.findUnique).not.toHaveBeenCalled();
    });

    it('fires for a deal created in Proposal; ignores same-stage and other stages', async () => {
      expect(await stage(null, DealStage.PROPOSAL)).toBe(true);
      tx.task.create.mockClear();
      expect(await stage(DealStage.PROPOSAL, DealStage.PROPOSAL)).toBe(false);
      expect(await stage(DealStage.PROPOSAL, DealStage.NEGOTIATION)).toBe(false);
      expect(await stage(null, DealStage.NEW_OPPORTUNITY)).toBe(false);
      expect(await stage(DealStage.PROPOSAL, DealStage.LOST)).toBe(false);
      expect(tx.task.create).not.toHaveBeenCalled();
    });
  });

  describe('DEAL_WON_KICKOFF', () => {
    it('creates a kick-off task due in 1 day and never touches the lead (conversion is core deal logic)', async () => {
      expect(await stage(DealStage.NEGOTIATION, DealStage.WON)).toBe(true);
      expect(tx.task.create.mock.calls[0][0].data).toMatchObject({ title: 'Kick-off: Big Deal', dealId: 'd1' });
      expect(daysUntil(tx.task.create.mock.calls[0][0].data.dueDate)).toBeCloseTo(1, 2);
      expect(tx.lead.update).not.toHaveBeenCalled();
      expect(tx.activity.create).not.toHaveBeenCalled();
    });

    it('creates nothing when the rule is disabled or already ran', async () => {
      tx.automationRule.findUnique.mockResolvedValue({ key: 'DEAL_WON_KICKOFF', enabled: false, dueInDays: 1 });
      expect(await stage(DealStage.NEGOTIATION, DealStage.WON)).toBe(false);
      tx.automationRule.findUnique.mockResolvedValue(null);
      tx.automationRun.createMany.mockResolvedValue({ count: 0 });
      expect(await stage(DealStage.NEGOTIATION, DealStage.WON)).toBe(false);
      expect(tx.task.create).not.toHaveBeenCalled();
    });
  });
});
