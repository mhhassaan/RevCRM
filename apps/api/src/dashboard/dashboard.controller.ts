import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { DashboardService } from './dashboard.service';
import { DashboardQueryDto } from './dto/dashboard-query.dto';
import { DashboardSummaryDto } from './dto/dashboard-summary.dto';
import { ApiErrors } from '../common/dto/error-response.dto';

@ApiTags('dashboard')
@ApiCookieAuth('access_token') @ApiBearerAuth()
@ApiErrors(400, 401)
@Controller('dashboard')
export class DashboardController {
  constructor(private dashboard: DashboardService) {}

  @Get('summary')
  @ApiOperation({
    summary: 'Dashboard metrics. Admin: overall (optionally one rep via ownerId). Sales rep: only their own records.',
  })
  @ApiOkResponse({ type: DashboardSummaryDto })
  summary(@Query() q: DashboardQueryDto, @CurrentUser() user: AuthUser) {
    return this.dashboard.summary(q, user);
  }
}
