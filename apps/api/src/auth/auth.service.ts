import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { getAppTimeZone, getTimeZoneSource } from '../common/utils/timezone';
import { publicUserSelect } from '../users/user.select';
import { issuedAtFor } from './token-validity';

// Compared against when the email is unknown so response time doesn't reveal which emails exist
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

@Injectable()
export class AuthService {
  constructor(private prisma: PrismaService, private jwt: JwtService) {}

  async login(email: string, password: string) {
    const found = await this.prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
    const passwordOk = await bcrypt.compare(password, found?.passwordHash ?? DUMMY_HASH);
    // Same generic message for unknown email, wrong password and inactive account
    if (!found || !passwordOk || !found.isActive) throw new UnauthorizedException('Invalid email or password');

    const token = await this.signToken(found);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: found.id }, select: publicUserSelect });
    return { token, user };
  }

  /** Signs a login token. `iat` is set explicitly so a token made right after a password change is still valid. */
  private signToken(user: { id: string; role: string; passwordChangedAt: Date | null }) {
    return this.jwt.signAsync({ sub: user.id, role: user.role, iat: issuedAtFor(user.passwordChangedAt) });
  }

  /**
   * The signed-in user changes their own password. Needs the current one (400 when wrong, not 401, so the
   * web app does not treat it as an expired session). Every other session of this user ends; the caller gets
   * a fresh token so this one carries on.
   */
  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const found = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await bcrypt.compare(currentPassword, found.passwordHash))) throw new BadRequestException('Current password is wrong');
    if (currentPassword === newPassword) throw new BadRequestException('The new password must be different from the current one');
    const passwordChangedAt = new Date();
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await bcrypt.hash(newPassword, 10), passwordChangedAt },
      select: publicUserSelect,
    });
    return { token: await this.signToken({ ...found, passwordChangedAt }), user };
  }

  /** The signed-in user plus the workspace time zone, so the web needs no extra request to know it. */
  async me(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: publicUserSelect });
    return { ...user, timeZone: getAppTimeZone(), timeZoneSource: getTimeZoneSource() };
  }
}
