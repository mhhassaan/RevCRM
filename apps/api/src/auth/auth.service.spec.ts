import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  const hash = bcrypt.hashSync('Correct123!', 4);
  const user = { id: 'u1', email: 'a@b.c', name: 'A', role: 'ADMIN', isActive: true, passwordHash: hash };
  let findUnique: jest.Mock;
  let findUniqueOrThrow: jest.Mock;
  let update: jest.Mock;
  let signAsync: jest.Mock;
  let service: AuthService;

  beforeEach(() => {
    findUnique = jest.fn().mockResolvedValue(user);
    findUniqueOrThrow = jest.fn().mockResolvedValue({ id: 'u1' });
    update = jest.fn().mockResolvedValue({ id: 'u1', name: 'A' });
    const prisma: any = { user: { findUnique, findUniqueOrThrow, update } };
    signAsync = jest.fn().mockResolvedValue('token');
    service = new AuthService(prisma, { signAsync } as unknown as JwtService);
  });

  it('returns a token and user for valid credentials', async () => {
    await expect(service.login('A@B.c', 'Correct123!')).resolves.toMatchObject({ token: 'token' });
    expect(findUnique).toHaveBeenCalledWith({ where: { email: 'a@b.c' } }); // email normalised
  });

  it('rejects a wrong password with the generic message', async () => {
    await expect(service.login('a@b.c', 'nope')).rejects.toThrow(new UnauthorizedException('Invalid email or password'));
  });

  it('rejects an unknown email with the same generic message', async () => {
    findUnique.mockResolvedValue(null);
    await expect(service.login('x@y.z', 'Correct123!')).rejects.toThrow('Invalid email or password');
  });

  it('rejects an inactive user even with the right password', async () => {
    findUnique.mockResolvedValue({ ...user, isActive: false });
    await expect(service.login('a@b.c', 'Correct123!')).rejects.toThrow('Invalid email or password');
  });

  it('stamps the token with a whole-second iat', async () => {
    await service.login('a@b.c', 'Correct123!');
    const payload = signAsync.mock.calls[0][0];
    expect(payload).toMatchObject({ sub: 'u1', role: 'ADMIN' });
    expect(Number.isInteger(payload.iat)).toBe(true);
  });

  it('a token made after a very recent password change is stamped after that change', async () => {
    const changed = new Date(Date.now() + 5000); // "just now", clock slightly ahead
    findUnique.mockResolvedValue({ ...user, passwordChangedAt: changed });
    await service.login('a@b.c', 'Correct123!');
    expect(signAsync.mock.calls[0][0].iat).toBeGreaterThan(Math.floor(changed.getTime() / 1000));
  });

  describe('changePassword', () => {
    beforeEach(() => findUniqueOrThrow.mockResolvedValue(user));

    it('400 "Current password is wrong" and nothing is saved', async () => {
      await expect(service.changePassword('u1', 'nope', 'Brand-new-1')).rejects.toThrow(new BadRequestException('Current password is wrong'));
      expect(update).not.toHaveBeenCalled();
    });

    it('refuses the same password again', async () => {
      await expect(service.changePassword('u1', 'Correct123!', 'Correct123!')).rejects.toThrow('must be different');
      expect(update).not.toHaveBeenCalled();
    });

    it('saves a hash and passwordChangedAt, and returns a fresh token', async () => {
      const result = await service.changePassword('u1', 'Correct123!', 'Brand-new-1');
      const data = update.mock.calls[0][0].data;
      expect(data.passwordHash).toMatch(/^\$2[aby]\$/);
      expect(await bcrypt.compare('Brand-new-1', data.passwordHash)).toBe(true);
      expect(data.passwordChangedAt).toBeInstanceOf(Date);
      expect(result.token).toBe('token');
      expect(signAsync.mock.calls[0][0].iat).toBeGreaterThan(Math.floor(data.passwordChangedAt.getTime() / 1000));
    });
  });
});
