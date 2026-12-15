import { LeadStatus, TaskSource } from '@prisma/client';
import { AutomationService } from './automation.service';

const lead: { id: string; name: string; ownerId: string | null } = { id: 'l1', name: 'Acme Corp', ownerId: 'owner-1' };

describe('AutomationService', () => {
  let tx: any;
  let notifications: any;
  let service: AutomationService;

  beforeEach(() => {
    tx = {
      automationRun: { createMany: jest.fn().mockResolvedValue({ count: 1 }), update: jest.fn() },
      task: { create: jest.fn().mockResolvedValue({ id: 't1' }) },
    };
    notifications = { automationTaskCreated: jest.fn().mockResolvedValue(true) };
    service = new AutomationService({} as any, notifications);
  });

  const change = (previousStatus: LeadStatus | null, newStatus: LeadStatus, l = lead) =>
    service.onLeadStatusChanged(tx, { lead: l, previousStatus, newStatus, actorId: 'actor-1' });

  it('creates an automation task when a lead becomes QUALIFIED', async () => {
    expect(await change(LeadStatus.CONTACTED, LeadStatus.QUALIFIED)).toBe(true);
    const data = tx.task.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      title: 'Follow up with qualified lead: Acme Corp', source: TaskSource.AUTOMATION,
      assigneeId: 'owner-1', createdById: null, leadId: 'l1',
    });
    const days = (data.dueDate.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(1.99);
    expect(days).toBeLessThan(2.01);
    expect(tx.automationRun.update.mock.calls[0][0].data).toEqual({ taskId: 't1' });
  });

  it('notifies once, with the created task and the acting user, only when it inserted the task', async () => {
    await change(LeadStatus.CONTACTED, LeadStatus.QUALIFIED);
    expect(notifications.automationTaskCreated).toHaveBeenCalledTimes(1);
    expect(notifications.automationTaskCreated).toHaveBeenCalledWith(tx, { id: 't1' }, 'actor-1');
    tx.automationRun.createMany.mockResolvedValue({ count: 0 }); // already ran
    await change(LeadStatus.CONTACTED, LeadStatus.QUALIFIED);
    expect(notifications.automationTaskCreated).toHaveBeenCalledTimes(1);
  });

  it('also fires for a lead created as QUALIFIED (no previous status)', async () => {
    expect(await change(null, LeadStatus.QUALIFIED)).toBe(true);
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
