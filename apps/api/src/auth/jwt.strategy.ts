import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Request } from 'express';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../prisma/prisma.service';
import { assertValidJwtSecret } from '../common/utils/jwt-secret';
import { AuthUser } from '../common/decorators/current-user.decorator';

export const AUTH_COOKIE = 'access_token';
const fromCookie = (req: Request) => req?.cookies?.[AUTH_COOKIE] ?? null;

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService, private prisma: PrismaService) {
    super({
      // Browser sends the cookie; Swagger/tests may send a Bearer header instead
      jwtFromRequest: ExtractJwt.fromExtractors([fromCookie, ExtractJwt.fromAuthHeaderAsBearerToken()]),
      ignoreExpiration: false,
      secretOrKey: assertValidJwtSecret(config.get<string>('JWT_SECRET')),
    });
  }

  /** Runs on every request: re-load the user so deactivation/role changes apply immediately. */
  async validate(payload: { sub: string }): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, name: true, role: true, isActive: true },
    });
    if (!user || !user.isActive) throw new UnauthorizedException('Unauthorized');
    const { isActive: _isActive, ...authUser } = user;
    return authUser;
  }
}
