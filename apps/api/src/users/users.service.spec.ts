import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let prisma: any;
  let service: UsersService;

  beforeEach(() => {
    prisma = { user: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn(), count: jest.fn() } };
    service = new UsersService(prisma);
  });

  it('blocks an admin from deactivating themselves', async () => {
    await expect(service.setStatus('me', false, 'me')).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('allows deactivating someone else and re-activating yourself', async () => {
    await service.setStatus('other', false, 'me');
    await service.setStatus('me', true, 'me');
    expect(prisma.user.update).toHaveBeenCalledTimes(2);
  });

  describe('update', () => {
    it('refuses to change your own role but allows renaming yourself', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'me', role: 'ADMIN', isActive: true });
      await expect(service.update('me', { role: 'SALES_REP' as any }, 'me')).rejects.toBeInstanceOf(BadRequestException);
      await service.update('me', { name: 'New', role: 'ADMIN' as any }, 'me');
      expect(prisma.user.update).toHaveBeenCalledTimes(1);
    });

    it('never demotes the last active admin', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'x', role: 'ADMIN', isActive: true });
      prisma.user.count.mockResolvedValue(0);
      await expect(service.update('x', { role: 'SALES_REP' as any }, 'someone')).rejects.toBeInstanceOf(ConflictException);
      prisma.user.count.mockResolvedValue(1);
      await service.update('x', { role: 'SALES_REP' as any }, 'someone');
      expect(prisma.user.update).toHaveBeenCalledTimes(1);
    });

    it('404 for an unknown user', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      await expect(service.update('nope', { name: 'x' }, 'me')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  it('rejects a duplicate email with 409', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'x' });
    await expect(service.create({ email: 'dup@crm.local', name: 'D', password: 'Password1' })).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('hashes the password and never stores it in plain text', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue({ id: 'n' });
    await service.create({ email: 'n@crm.local', name: 'N', password: 'Password1' });
    const data = prisma.user.create.mock.calls[0][0].data;
    expect(data.passwordHash).not.toBe('Password1');
    expect(data.passwordHash).toMatch(/^\$2[aby]\$/);
  });

  describe('resetPassword', () => {
    it('hashes the new password, records the change time and returns no hash', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'x' });
      prisma.user.update.mockResolvedValue({ id: 'x' });
      await service.resetPassword('x', 'Brand-new-1', 'admin');
      const { data, select } = prisma.user.update.mock.calls[0][0];
      expect(data.passwordHash).toMatch(/^\$2[aby]\$/);
      expect(data.passwordChangedAt).toBeInstanceOf(Date);
      expect(select.passwordHash).toBeUndefined();
    });

    it('400 for your own account (use Change password), 404 for an unknown user', async () => {
      await expect(service.resetPassword('me', 'Brand-new-1', 'me')).rejects.toBeInstanceOf(BadRequestException);
      prisma.user.findUnique.mockResolvedValue(null);
      await expect(service.resetPassword('nope', 'Brand-new-1', 'me')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });
  });
});
