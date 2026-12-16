import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { ApiErrors } from '../common/dto/error-response.dto';
import { AutomationRulesService } from './automation-rules.service';
import { UpdateAutomationRuleDto } from './dto/update-automation-rule.dto';

@ApiTags('automation')
@ApiCookieAuth('access_token') @ApiBearerAuth()
@ApiErrors(401)
@Controller('automation/rules')
export class AutomationController {
  constructor(private rules: AutomationRulesService) {}

  @Get()
  @ApiOkResponse()
  @ApiOperation({ summary: 'The built-in automation rules with their settings and how often each ran (any signed-in user)' })
  list() {
    return this.rules.list();
  }

  @Patch(':key') @Roles(Role.ADMIN)
  @ApiOkResponse()
  @ApiErrors(400, 403, 404)
  @ApiOperation({ summary: 'Switch a rule on/off and/or change its due days (admin). Applies to new events only.' })
  update(@Param('key') key: string, @Body() dto: UpdateAutomationRuleDto, @CurrentUser() me: AuthUser) {
    return this.rules.update(key, dto, me.id);
  }
}
