import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Role, TaskStatus } from '@prisma/client';
import { completedAtFor, presentTask, TasksService } from './tasks.service';

const rep = { id: 'rep-1', email: 'r@x.co', name: 'Rep', role: Role.SALES_REP };
const admin = { id: 'admin-1', email: 'a@x.co', name: 'Admin', role: Role.ADMIN };
const inOneDay = new Date(Date.now() + 86_400_000).toISOString();

describe('TasksService business rules', () => {
  let prisma: any;
  let leads: any;
  let deals: any;
  let notifications: any;
  let service: TasksService;

  beforeEach(() => {
    prisma = {
      task: {
        create: jest.fn().mockResolvedValue({ id: 't1', status: 'PENDING', dueDate: new Date(), contact: null }),
        update: jest.fn().mockResolvedValue({ id: 't1', status: 'PENDING', dueDate: new Date(), contact: null }),
        findFirst: jest.fn(),
      },
      user: { findUnique: jest.fn() },
      contact: { findUnique: jest.fn() },
      $transaction: jest.fn((fn: any) => fn(prisma)),
    };
    notifications = { taskAssigned: jest.fn() };
    leads = { findAccessibleOrThrow: jest.fn().mockResolvedValue({ id: 'l1' }) };
    deals = { findAccessibleOrThrow: jest.fn().mockResolvedValue({ id: 'd1' }) };
    service = new TasksService(prisma, leads, deals, notifications);
  });

  describe('create', () => {
    it('requires at least one of leadId / dealId / contactId (400)', async () => {
      await expect(service.create({ title: 'x', dueDate: inOneDay }, rep)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.task.create).not.toHaveBeenCalled();
    });

    it('assigns a rep\'s task to the rep when assigneeId is omitted', async () => {
      await service.create({ title: 'x', dueDate: inOneDay, leadId: 'l1' }, rep);
      expect(leads.findAccessibleOrThrow).toHaveBeenCalledWith('l1', rep);
      expect(prisma.task.create.mock.calls[0][0].data).toMatchObject({ assigneeId: 'rep-1', createdById: 'rep-1' });
    });

    it('rejects (403) a rep assigning a task to someone else', async () => {
      await expect(service.create({ title: 'x', dueDate: inOneDay, leadId: 'l1', assigneeId: 'other' }, rep))
        .rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.task.create).not.toHaveBeenCalled();
    });

    it('lets an admin assign to an active user but not an inactive one', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'u2', isActive: true });
      await service.create({ title: 'x', dueDate: inOneDay, dealId: 'd1', assigneeId: 'u2' }, admin);
      expect(prisma.task.create.mock.calls[0][0].data.assigneeId).toBe('u2');

      prisma.user.findUnique.mockResolvedValue({ id: 'u3', isActive: false });
      await expect(service.create({ title: 'x', dueDate: inOneDay, dealId: 'd1', assigneeId: 'u3' }, admin))
        .rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects (400) a contact that does not exist', async () => {
      prisma.contact.findUnique.mockResolvedValue(null);
      await expect(service.create({ title: 'x', dueDate: inOneDay, contactId: 'c1' }, rep)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('propagates the 404 when the linked lead is not accessible', async () => {
      leads.findAccessibleOrThrow.mockRejectedValue(new NotFoundException('Lead not found'));
      await expect(service.create({ title: 'x', dueDate: inOneDay, leadId: 'l1' }, rep)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.task.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('returns 404 for a task not assigned to the rep (scoped lookup)', async () => {
      prisma.task.findFirst.mockResolvedValue(null);
      await expect(service.update('t1', { title: 'y' }, rep)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.task.findFirst).toHaveBeenCalledWith({ where: { id: 't1', assigneeId: 'rep-1' } });
    });

    it('rejects (403) a rep reassigning their task', async () => {
      prisma.task.findFirst.mockResolvedValue({ id: 't1', assigneeId: 'rep-1', status: 'PENDING', completedAt: null });
      await expect(service.update('t1', { assigneeId: 'other' }, rep)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('notifies the new assignee only when an admin reassigns, not on other edits', async () => {
      prisma.task.findFirst.mockResolvedValue({ id: 't1', assigneeId: 'rep-1', status: 'PENDING', completedAt: null });
      prisma.task.update.mockResolvedValue({ id: 't1', title: 'x', assigneeId: 'rep-1', status: 'PENDING', dueDate: new Date(), contact: null });
      await service.update('t1', { title: 'y' }, admin);
      expect(notifications.taskAssigned).not.toHaveBeenCalled();

      prisma.user.findUnique.mockResolvedValue({ id: 'rep-2', isActive: true });
      prisma.task.update.mockResolvedValue({ id: 't1', title: 'x', assigneeId: 'rep-2', status: 'PENDING', dueDate: new Date(), contact: null });
      await service.update('t1', { assigneeId: 'rep-2' }, admin);
      expect(notifications.taskAssigned).toHaveBeenCalledTimes(1);
      expect(notifications.taskAssigned.mock.calls[0][2]).toBe('admin-1');
    });

    it('sets completedAt when completing and clears it when reopening', async () => {
      prisma.task.findFirst.mockResolvedValue({ id: 't1', assigneeId: 'rep-1', status: 'PENDING', completedAt: null });
      await service.update('t1', { status: TaskStatus.COMPLETED }, rep);
      expect(prisma.task.update.mock.calls[0][0].data.completedAt).toBeInstanceOf(Date);

      const done = new Date('2026-01-01');
      prisma.task.findFirst.mockResolvedValue({ id: 't1', assigneeId: 'rep-1', status: 'COMPLETED', completedAt: done });
      await service.update('t1', { status: TaskStatus.PENDING }, rep);
      expect(prisma.task.update.mock.calls[1][0].data.completedAt).toBeNull();
    });
  });
});

describe('completedAtFor', () => {
  const now = new Date('2026-02-01T00:00:00Z');
  const done = new Date('2026-01-01T00:00:00Z');
  it('keeps the old completedAt when the status is not part of the update or unchanged', () => {
    expect(completedAtFor({ status: 'COMPLETED', completedAt: done }, undefined, now)).toBe(done);
    expect(completedAtFor({ status: 'COMPLETED', completedAt: done }, 'COMPLETED', now)).toBe(done);
  });
  it('cancelling a pending task does not set completedAt', () => {
    expect(completedAtFor({ status: 'PENDING', completedAt: null }, 'CANCELLED', now)).toBeNull();
  });
  it('clears it when leaving COMPLETED for any other status', () => {
    expect(completedAtFor({ status: 'COMPLETED', completedAt: done }, 'CANCELLED', now)).toBeNull();
  });
});

describe('presentTask', () => {
  const base = { id: 't', contact: { id: 'c', firstName: 'A', lastName: 'B' } } as any;
  const now = new Date('2026-02-01T00:00:00Z');
  it('flags only PENDING tasks with a past due date as overdue and flattens the contact name', () => {
    const past = new Date('2026-01-01');
    expect(presentTask({ ...base, status: 'PENDING', dueDate: past }, now)).toMatchObject({ isOverdue: true, contact: { id: 'c', name: 'A B' } });
    expect(presentTask({ ...base, status: 'COMPLETED', dueDate: past }, now).isOverdue).toBe(false);
    expect(presentTask({ ...base, status: 'PENDING', dueDate: new Date('2026-03-01') }, now).isOverdue).toBe(false);
  });
});
