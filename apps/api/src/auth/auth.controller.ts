import { Body, Controller, Get, HttpCode, Post, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { AuthService } from './auth.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { AUTH_COOKIE } from './jwt.strategy';
import { Public } from '../common/decorators/public.decorator';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { ApiErrors } from '../common/dto/error-response.dto';
import { LoginThrottle } from '../common/throttle.config';

const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
};
const EIGHT_HOURS_MS = 8 * 60 * 60 * 1000; // keep in sync with JWT_EXPIRES_IN default

@ApiTags('auth')
@ApiErrors(400)
@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  @Public()
  @LoginThrottle()
  @Post('login')
  @ApiOkResponse()
  @HttpCode(200)
  @ApiOperation({ summary: 'Log in; sets the httpOnly access_token cookie and returns the user' })
  @ApiErrors(401, 429)
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
    const { token, user } = await this.auth.login(dto.email, dto.password);
    res.cookie(AUTH_COOKIE, token, { ...cookieOptions, maxAge: EIGHT_HOURS_MS });
    return user;
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  @ApiOperation({ summary: 'Clear the auth cookie' })
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(AUTH_COOKIE, cookieOptions);
  }

  @Post('change-password')
  @LoginThrottle()
  @HttpCode(200)
  @ApiOkResponse()
  @ApiCookieAuth('access_token') @ApiBearerAuth()
  @ApiOperation({
    summary: 'Change your own password',
    description: 'Needs the current password (400 when it is wrong). Your other sessions end; this one gets a fresh cookie and carries on. Limited like login.',
  })
  @ApiErrors(401, 429)
  async changePassword(@CurrentUser() me: AuthUser, @Body() dto: ChangePasswordDto, @Res({ passthrough: true }) res: Response) {
    const { token, user } = await this.auth.changePassword(me.id, dto.currentPassword, dto.newPassword);
    res.cookie(AUTH_COOKIE, token, { ...cookieOptions, maxAge: EIGHT_HOURS_MS });
    return user;
  }

  @Get('me')
  @ApiOkResponse()
  @ApiCookieAuth('access_token') @ApiBearerAuth()
  @ApiOperation({ summary: 'Current signed-in user, plus `timeZone` (the zone used for day-based logic: APP_TIMEZONE, else the X-Time-Zone header, else UTC) and `timeZoneSource`' })
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }
}
