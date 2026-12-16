import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { LeadsService } from './leads.service';

const rep = { id: 'rep-1', email: 'r@x.co', name: 'Rep', role: Role.SALES_REP };
const admin = { id: 'admin-1', email: 'a@x.co', name: 'Admin', role: Role.ADMIN };

describe('LeadsService business rules', () => {
  let prisma: any;
  let notifications: any;
  let service: LeadsService;

  beforeEach(() => {
    prisma = {
      leadStatusHistory: { create: jest.fn() },
      task: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      deal: { findMany: jest.fn().mockResolvedValue([]), updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      lead: { create: jest.fn().mockResolvedValue({ id: 'l1' }), update: jest.fn().mockResolvedValue({ id: 'l1' }), findFirst: jest.fn() },
      user: { findUnique: jest.fn() },
      company: { findUnique: jest.fn() },
      contact: { findUnique: jest.fn() },
      // Run the transaction callback against the same mock
      $transaction: jest.fn((fn: any) => fn(prisma)),
    };
    notifications = { leadAssigned: jest.fn() };
    service = new LeadsService(prisma, { onLeadCreated: jest.fn(), onLeadStatusChanged: jest.fn() } as any, notifications);
  });

  it('forces the owner to the rep when a rep creates a lead without ownerId', async () => {
    await service.create({ name: 'A' }, rep);
    expect(prisma.lead.create.mock.calls[0][0].data.ownerId).toBe('rep-1');
  });

  it('lets a rep send their own id as owner', async () => {
    await service.create({ name: 'A', ownerId: 'rep-1' }, rep);
    expect(prisma.lead.create.mock.calls[0][0].data.ownerId).toBe('rep-1');
  });

  it('rejects (403) a rep assigning a new lead to another owner', async () => {
    await expect(service.create({ name: 'A', ownerId: 'someone-else' }, rep)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.lead.create).not.toHaveBeenCalled();
  });

  it('rejects (403) a rep reassigning their lead through update', async () => {
    prisma.lead.findFirst.mockResolvedValue({ id: 'l1', ownerId: 'rep-1', status: 'NEW' });
    await expect(service.update('l1', { ownerId: 'someone-else' }, rep)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.lead.update).not.toHaveBeenCalled();
  });

  it('rejects (400) an admin assigning a lead to an inactive user', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'u2', isActive: false });
    await expect(service.create({ name: 'A', ownerId: 'u2' }, admin)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.lead.create).not.toHaveBeenCalled();
  });

  it('rejects (400) an admin assigning to a user that does not exist', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(service.create({ name: 'A', ownerId: 'ghost' }, admin)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('lets an admin assign to an active user', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'u2', isActive: true });
    await service.create({ name: 'A', ownerId: 'u2' }, admin);
    expect(prisma.lead.create.mock.calls[0][0].data.ownerId).toBe('u2');
  });

  it('keeps the current owner when an admin does not send ownerId', async () => {
    prisma.lead.findFirst.mockResolvedValue({ id: 'l1', ownerId: 'u9', status: 'NEW' });
    await service.update('l1', { name: 'B' }, admin);
    expect(prisma.lead.update.mock.calls[0][0].data.ownerId).toBe('u9');
  });

  it('notifies the new owner only when the owner changed', async () => {
    prisma.lead.findFirst.mockResolvedValue({ id: 'l1', ownerId: 'rep-1', status: 'NEW' });
    prisma.lead.update.mockResolvedValue({ id: 'l1', ownerId: 'rep-1' });
    await service.update('l1', { name: 'B' }, admin);
    expect(notifications.leadAssigned).not.toHaveBeenCalled();

    prisma.user.findUnique.mockResolvedValue({ id: 'u9', isActive: true });
    prisma.lead.update.mockResolvedValue({ id: 'l1', ownerId: 'u9' });
    await service.update('l1', { ownerId: 'u9' }, admin);
    expect(notifications.leadAssigned).toHaveBeenCalledTimes(1);
    expect(notifications.leadAssigned.mock.calls[0][2]).toBe('admin-1');
  });

  it('moves open automatic tasks to the new owner and reports how many; unassigning moves nothing', async () => {
    prisma.lead.findFirst.mockResolvedValue({ id: 'l1', ownerId: null, status: 'NEW' });
    prisma.user.findUnique.mockResolvedValue({ id: 'u9', isActive: true });
    prisma.lead.update.mockResolvedValue({ id: 'l1', ownerId: 'u9' });
    prisma.task.updateMany.mockResolvedValue({ count: 2 });
    await service.update('l1', { ownerId: 'u9' }, admin);
    expect(prisma.task.updateMany.mock.calls[0][0]).toMatchObject({
      where: { OR: [{ leadId: 'l1' }], status: 'PENDING', source: 'AUTOMATION' }, data: { assigneeId: 'u9' },
    });
    expect(notifications.leadAssigned.mock.calls[0][3]).toEqual({ deals: 0, tasks: 2 });

    prisma.task.updateMany.mockClear();
    prisma.lead.findFirst.mockResolvedValue({ id: 'l1', ownerId: 'u9', status: 'NEW' });
    prisma.lead.update.mockResolvedValue({ id: 'l1', ownerId: null });
    await service.update('l1', { ownerId: null }, admin);
    expect(prisma.task.updateMany).not.toHaveBeenCalled();
  });

  it('moves the open deals (and their automatic tasks) to the new owner, not Won/Lost/archived ones', async () => {
    prisma.lead.findFirst.mockResolvedValue({ id: 'l1', ownerId: 'u1', status: 'NEW' });
    prisma.user.findUnique.mockResolvedValue({ id: 'u9', isActive: true });
    prisma.lead.update.mockResolvedValue({ id: 'l1', ownerId: 'u9' });
    prisma.deal.findMany.mockResolvedValue([{ id: 'd1' }, { id: 'd2' }]);
    prisma.deal.updateMany.mockResolvedValue({ count: 2 });
    prisma.task.updateMany.mockResolvedValue({ count: 3 });
    await service.update('l1', { ownerId: 'u9' }, admin);

    expect(prisma.deal.findMany.mock.calls[0][0].where).toEqual({
      leadId: 'l1', archivedAt: null, stage: { notIn: ['WON', 'LOST'] }, NOT: { ownerId: 'u9' },
    });
    expect(prisma.deal.updateMany).toHaveBeenCalledWith({ where: { id: { in: ['d1', 'd2'] } }, data: { ownerId: 'u9' } });
    expect(prisma.task.updateMany.mock.calls[0][0].where.OR).toEqual([{ leadId: 'l1' }, { dealId: { in: ['d1', 'd2'] } }]);
    expect(notifications.leadAssigned.mock.calls[0][3]).toEqual({ deals: 2, tasks: 3 });
  });

  it('does not touch deals when the owner did not change or the lead is unassigned', async () => {
    prisma.lead.findFirst.mockResolvedValue({ id: 'l1', ownerId: 'u9', status: 'NEW' });
    prisma.lead.update.mockResolvedValue({ id: 'l1', ownerId: 'u9' });
    await service.update('l1', { notes: 'x' }, admin);
    prisma.lead.update.mockResolvedValue({ id: 'l1', ownerId: null });
    await service.update('l1', { ownerId: null }, admin);
    expect(prisma.deal.findMany).not.toHaveBeenCalled();
    expect(prisma.deal.updateMany).not.toHaveBeenCalled();
  });

  it('records a history row on create and only on a real status change', async () => {
    prisma.lead.create.mockResolvedValue({ id: 'l1', status: 'NEW' });
    await service.create({ name: 'A' }, rep);
    expect(prisma.leadStatusHistory.create).toHaveBeenLastCalledWith({ data: { leadId: 'l1', fromStatus: null, toStatus: 'NEW', changedById: 'rep-1' } });

    prisma.leadStatusHistory.create.mockClear();
    prisma.lead.findFirst.mockResolvedValue({ id: 'l1', ownerId: 'rep-1', status: 'NEW' });
    prisma.lead.update.mockResolvedValue({ id: 'l1', ownerId: 'rep-1', status: 'NEW' });
    await service.update('l1', { status: 'NEW' as any }, rep);
    expect(prisma.leadStatusHistory.create).not.toHaveBeenCalled();
    await service.update('l1', { status: 'CONTACTED' as any }, rep);
    expect(prisma.leadStatusHistory.create).toHaveBeenCalledWith({ data: { leadId: 'l1', fromStatus: 'NEW', toStatus: 'CONTACTED', changedById: 'rep-1' } });
  });

  it('findAccessibleOrThrow scopes reps to their own leads and returns 404 otherwise', async () => {
    prisma.lead.findFirst.mockResolvedValue(null);
    await expect(service.findAccessibleOrThrow('l1', rep)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.lead.findFirst).toHaveBeenCalledWith({ where: { id: 'l1', ownerId: 'rep-1' } });
    prisma.lead.findFirst.mockResolvedValue({ id: 'l1' });
    await service.findAccessibleOrThrow('l1', admin);
    expect(prisma.lead.findFirst).toHaveBeenLastCalledWith({ where: { id: 'l1' } });
  });

  it('rejects a companyId that does not exist', async () => {
    prisma.company.findUnique.mockResolvedValue(null);
    await expect(
      service.create({ name: 'A', companyId: '11111111-1111-1111-1111-111111111111' }, rep),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
