import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { getAppTimeZone, getTimeZoneSource } from '../common/utils/timezone';
import { publicUserSelect } from '../users/user.select';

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

    const token = await this.jwt.signAsync({ sub: found.id, role: found.role });
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: found.id }, select: publicUserSelect });
    return { token, user };
  }

  /** The signed-in user plus the workspace time zone, so the web needs no extra request to know it. */
  async me(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: publicUserSelect });
    return { ...user, timeZone: getAppTimeZone(), timeZoneSource: getTimeZoneSource() };
  }
}
