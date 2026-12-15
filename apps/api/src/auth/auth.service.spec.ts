import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  const hash = bcrypt.hashSync('Correct123!', 4);
  const user = { id: 'u1', email: 'a@b.c', name: 'A', role: 'ADMIN', isActive: true, passwordHash: hash };
  let findUnique: jest.Mock;
  let service: AuthService;

  beforeEach(() => {
    findUnique = jest.fn().mockResolvedValue(user);
    const prisma: any = { user: { findUnique, findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'u1' }) } };
    const jwt = { signAsync: jest.fn().mockResolvedValue('token') } as unknown as JwtService;
    service = new AuthService(prisma, jwt);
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
});
