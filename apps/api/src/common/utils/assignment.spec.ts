import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { resolveAssignedUser } from './assignment';

const admin = { id: 'admin', role: Role.ADMIN };
const rep = { id: 'rep', role: Role.SALES_REP };

describe('resolveAssignedUser', () => {
  let users: Record<string, { id: string; isActive: boolean } | null>;
  let findUnique: jest.Mock;
  let prisma: { user: { findUnique: jest.Mock } };

  beforeEach(() => {
    users = { active: { id: 'active', isActive: true }, gone: { id: 'gone', isActive: false } };
    findUnique = jest.fn(async ({ where }: { where: { id: string } }) => users[where.id] ?? null);
    prisma = { user: { findUnique } };
  });
  const run = (requested: string | undefined, user: any, fallback: string | null | undefined, opts?: { fallbackIsDefault?: boolean }) =>
    resolveAssignedUser(prisma, requested, user, fallback, 'deal', opts);

  it('reps: themselves, or a 403 for someone else', async () => {
    expect(await run(undefined, rep, undefined)).toBe('rep');
    expect(await run('rep', rep, undefined)).toBe('rep');
    await expect(run('active', rep, undefined)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('admin: an active user is accepted, an unknown or inactive one is a 400', async () => {
    expect(await run('active', admin, undefined)).toBe('active');
    await expect(run('gone', admin, undefined)).rejects.toThrow('Cannot assign a deal to an inactive user');
    await expect(run('nobody', admin, undefined)).rejects.toThrow('User not found');
  });

  it('admin: re-sending the current (inactive) owner on an update is not a change and is not checked', async () => {
    expect(await run('gone', admin, 'gone')).toBe('gone');
    expect(findUnique).not.toHaveBeenCalled();
    await expect(run('gone', admin, 'active')).rejects.toBeInstanceOf(BadRequestException); // a real change to inactive still fails
  });

  it('admin, not sent: keeps the current value even when that user is inactive', async () => {
    expect(await run(undefined, admin, 'gone')).toBe('gone');
    expect(await run(undefined, admin, undefined)).toBe('admin');
  });

  describe('fallbackIsDefault (a new deal: default owner = the lead owner)', () => {
    const opts = { fallbackIsDefault: true };
    it('uses an active lead owner', async () => {
      expect(await run(undefined, admin, 'active', opts)).toBe('active');
    });
    it('uses the admin when the lead owner is inactive, unknown or missing', async () => {
      expect(await run(undefined, admin, 'gone', opts)).toBe('admin');
      expect(await run(undefined, admin, 'nobody', opts)).toBe('admin');
      expect(await run(undefined, admin, null, opts)).toBe('admin');
    });
    it('an explicit inactive owner is still rejected, even when it is the lead owner', async () => {
      await expect(run('gone', admin, 'gone', opts)).rejects.toBeInstanceOf(BadRequestException);
    });
    it('a rep still gets themselves', async () => {
      expect(await run(undefined, rep, 'rep', opts)).toBe('rep');
    });
  });
});
