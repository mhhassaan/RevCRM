import { NotFoundException } from '@nestjs/common';
import { NotificationType } from '@prisma/client';
import { NotificationsService, shouldNotify, movedWorkText } from './notifications.service';

describe('movedWorkText', () => {
  it.each([
    [{}, undefined], [{ deals: 0, tasks: 0 }, undefined],
    [{ tasks: 1 }, 'Includes 1 open task.'], [{ tasks: 2 }, 'Includes 2 open tasks.'],
    [{ deals: 1 }, 'Includes 1 open deal.'], [{ deals: 2, tasks: 1 }, 'Includes 2 open deals and 1 open task.'],
    [{ deals: 1, tasks: 3 }, 'Includes 1 open deal and 3 open tasks.'],
  ])('%j -> %s', (moved, text) => {
    expect(movedWorkText(moved)).toBe(text);
  });
});

describe('shouldNotify', () => {
  it('notifies someone other than the actor', () => expect(shouldNotify('u2', 'u1')).toBe(true));
  it('never notifies the actor about their own action', () => expect(shouldNotify('u1', 'u1')).toBe(false));
  it('skips a missing recipient (unowned lead)', () => {
    expect(shouldNotify(null, 'u1')).toBe(false);
    expect(shouldNotify(undefined, 'u1')).toBe(false);
  });
  it('notifies when there is no actor (system)', () => expect(shouldNotify('u2', null)).toBe(true));
});

describe('NotificationsService', () => {
  let prisma: any;
  let tx: any;
  let service: NotificationsService;

  beforeEach(() => {
    prisma = {
      notification: {
        findFirst: jest.fn(), findUniqueOrThrow: jest.fn(), update: jest.fn().mockResolvedValue({ id: 'n1' }),
        updateMany: jest.fn().mockResolvedValue({ count: 2 }), count: jest.fn().mockResolvedValue(4),
      },
    };
    tx = { notification: { create: jest.fn().mockResolvedValue({}) } };
    service = new NotificationsService(prisma);
  });

  it('lead assigned: writes one row for the new owner, none when the owner is the actor', async () => {
    expect(await service.leadAssigned(tx, { id: 'l1', name: 'Acme', ownerId: 'rep' }, 'admin')).toBe(true);
    expect(tx.notification.create.mock.calls[0][0].data).toMatchObject({
      userId: 'rep', actorId: 'admin', type: NotificationType.LEAD_ASSIGNED, leadId: 'l1',
    });
    expect(await service.leadAssigned(tx, { id: 'l1', name: 'Acme', ownerId: 'rep' }, 'rep')).toBe(false);
    expect(await service.leadAssigned(tx, { id: 'l1', name: 'Acme', ownerId: null }, 'admin')).toBe(false);
    expect(tx.notification.create).toHaveBeenCalledTimes(1);
  });

  it('task assigned: skips self-assignment', async () => {
    expect(await service.taskAssigned(tx, { id: 't1', title: 'Call', assigneeId: 'a' }, 'a')).toBe(false);
    expect(await service.taskAssigned(tx, { id: 't1', title: 'Call', assigneeId: 'a' }, 'admin')).toBe(true);
    expect(tx.notification.create.mock.calls[0][0].data).toMatchObject({ userId: 'a', taskId: 't1' });
  });

  it('deal stage: names both stages and skips the owner\'s own change', async () => {
    const deal = { id: 'd1', title: 'Big deal', ownerId: 'rep' };
    expect(await service.dealStageChanged(tx, deal, 'NEGOTIATION', 'WON', 'rep')).toBe(false);
    expect(await service.dealStageChanged(tx, deal, 'NEGOTIATION', 'WON', 'admin')).toBe(true);
    expect(tx.notification.create.mock.calls[0][0].data.title).toBe('Big deal moved from Negotiation to Won');
  });

  it('automation: notifies the assignee unless they triggered the rule themselves', async () => {
    const task = { id: 't1', title: 'Follow up', assigneeId: 'rep', leadId: 'l1', dealId: null };
    expect(await service.automationTaskCreated(tx, task, 'rep', 'Why')).toBe(false);
    expect(await service.automationTaskCreated(tx, task, 'admin', 'Why')).toBe(true);
    expect(tx.notification.create.mock.calls[0][0].data).toMatchObject({
      type: NotificationType.AUTOMATION_TASK_CREATED, leadId: 'l1', taskId: 't1', body: 'Why',
    });
  });

  it('automation: a deal task links the notification to the deal', async () => {
    const task = { id: 't2', title: 'Kick-off: Big deal', assigneeId: 'rep', leadId: null, dealId: 'd1' };
    await service.automationTaskCreated(tx, task, 'admin', 'Why');
    expect(tx.notification.create.mock.calls[0][0].data).toMatchObject({ dealId: 'd1', taskId: 't2', leadId: undefined });
  });

  it('markRead: another user\'s notification is a 404 and nothing is updated', async () => {
    prisma.notification.findFirst.mockResolvedValue(null);
    await expect(service.markRead('n1', 'me')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.notification.findFirst).toHaveBeenCalledWith({ where: { id: 'n1', userId: 'me' } });
    expect(prisma.notification.update).not.toHaveBeenCalled();
  });

  it('markRead: an already-read notification keeps its first readAt', async () => {
    prisma.notification.findFirst.mockResolvedValue({ id: 'n1', readAt: new Date() });
    prisma.notification.findUniqueOrThrow.mockResolvedValue({ id: 'n1' });
    await service.markRead('n1', 'me');
    expect(prisma.notification.update).not.toHaveBeenCalled();
  });

  it('read-all only touches my unread rows', async () => {
    expect(await service.markAllRead('me')).toEqual({ updated: 2 });
    expect(prisma.notification.updateMany.mock.calls[0][0].where).toEqual({ userId: 'me', readAt: null });
  });

  it('unread-count counts only mine and unread', async () => {
    expect(await service.unreadCount('me')).toEqual({ count: 4 });
    expect(prisma.notification.count).toHaveBeenCalledWith({ where: { userId: 'me', readAt: null } });
  });
});
