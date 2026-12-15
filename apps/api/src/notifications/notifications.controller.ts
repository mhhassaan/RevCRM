import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { ApiErrors } from '../common/dto/error-response.dto';
import { ListNotificationsDto } from './dto/list-notifications.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@ApiCookieAuth('access_token') @ApiBearerAuth()
@ApiErrors(400, 401)
@Controller('notifications')
export class NotificationsController {
  constructor(private notifications: NotificationsService) {}

  @Get()
  @ApiOkResponse()
  @ApiOperation({ summary: 'My notifications, newest first. unreadOnly=true hides read ones. Paginated.' })
  list(@Query() q: ListNotificationsDto, @CurrentUser() user: AuthUser) {
    return this.notifications.list(q, user.id);
  }

  @Get('unread-count')
  @ApiOkResponse({ schema: { example: { count: 3 } } })
  @ApiOperation({ summary: 'Number of my unread notifications' })
  unreadCount(@CurrentUser() user: AuthUser) {
    return this.notifications.unreadCount(user.id);
  }

  @Post('read-all')
  @HttpCode(200)
  @ApiOkResponse({ schema: { example: { updated: 3 } } })
  @ApiOperation({ summary: 'Mark all my notifications as read' })
  readAll(@CurrentUser() user: AuthUser) {
    return this.notifications.markAllRead(user.id);
  }

  @Patch(':id/read')
  @ApiOkResponse()
  @ApiErrors(404)
  @ApiOperation({ summary: 'Mark one of my notifications as read (another user\'s is a 404)' })
  read(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.notifications.markRead(id, user.id);
  }
}
