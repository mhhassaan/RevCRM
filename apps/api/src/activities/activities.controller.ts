import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { ActivitiesService } from './activities.service';
import { CreateActivityDto } from './dto/create-activity.dto';
import { ListActivitiesDto } from './dto/list-activities.dto';

@ApiTags('activities')
@ApiCookieAuth('access_token') @ApiBearerAuth()
@Controller('activities')
export class ActivitiesController {
  constructor(private activities: ActivitiesService) {}

  @Get()
  @ApiOperation({ summary: 'Activity feed of one lead or deal (leadId or dealId), newest first, paginated' })
  list(@Query() q: ListActivitiesDto, @CurrentUser() user: AuthUser) {
    return this.activities.list(q, user);
  }

  @Post()
  @ApiOperation({ summary: 'Add a note/call/email/meeting to a lead or deal you can access' })
  create(@Body() dto: CreateActivityDto, @CurrentUser() user: AuthUser) {
    return this.activities.create(dto, user);
  }
}
