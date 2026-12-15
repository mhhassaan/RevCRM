import { BadRequestException, ConflictException } from '@nestjs/common';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let prisma: any;
  let service: UsersService;

  beforeEach(() => {
    prisma = { user: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() } };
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
});
