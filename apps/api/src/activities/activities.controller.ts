import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { ActivitiesService } from './activities.service';
import { CreateActivityDto } from './dto/create-activity.dto';
import { ListActivitiesDto } from './dto/list-activities.dto';
import { RecentActivitiesDto } from './dto/recent-activities.dto';
import { ApiErrors } from '../common/dto/error-response.dto';

@ApiTags('activities')
@ApiCookieAuth('access_token') @ApiBearerAuth()
@ApiErrors(400, 401)
@Controller('activities')
export class ActivitiesController {
  constructor(private activities: ActivitiesService) {}

  @Get()
  @ApiOkResponse()
  @ApiOperation({ summary: 'Activity feed of one lead or deal (leadId or dealId), newest first, paginated' })
  list(@Query() q: ListActivitiesDto, @CurrentUser() user: AuthUser) {
    return this.activities.list(q, user);
  }

  @Get('recent')
  @ApiOkResponse()
  @ApiOperation({ summary: 'Latest activities across the leads and deals you can see (admin: all, rep: own), newest first' })
  recent(@Query() q: RecentActivitiesDto, @CurrentUser() user: AuthUser) {
    return this.activities.recent(q.limit, user);
  }

  @Post()
  @ApiCreatedResponse()
  @ApiOperation({ summary: 'Add a note/call/email/meeting to a lead or deal you can access' })
  create(@Body() dto: CreateActivityDto, @CurrentUser() user: AuthUser) {
    return this.activities.create(dto, user);
  }
}
