import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { DealsService } from './deals.service';
import { ChangeStageDto } from './dto/change-stage.dto';
import { CreateDealDto } from './dto/create-deal.dto';
import { ListDealsDto } from './dto/list-deals.dto';
import { UpdateDealDto } from './dto/update-deal.dto';
import { ApiErrors } from '../common/dto/error-response.dto';

@ApiTags('deals')
@ApiCookieAuth('access_token') @ApiBearerAuth()
@ApiErrors(400, 401)
@Controller('deals')
export class DealsController {
  constructor(private deals: DealsService) {}

  @Get()
  @ApiOkResponse()
  @ApiOperation({ summary: 'List deals (reps: own only). Search, filters, sort, pagination. Value is a number.' })
  list(@Query() q: ListDealsDto, @CurrentUser() user: AuthUser) {
    return this.deals.list(q, user);
  }

  @Get(':id')
  @ApiOkResponse()
  @ApiErrors(404)
  @ApiOperation({ summary: 'Deal detail with lead, company, contact, owner, stage history, activities and tasks (404 if not yours)' })
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.deals.get(id, user);
  }

  @Post()
  @ApiCreatedResponse()
  @ApiOperation({ summary: 'Create a deal on a lead you can access. Writes the initial stage-history row.' })
  create(@Body() dto: CreateDealDto, @CurrentUser() user: AuthUser) {
    return this.deals.create(dto, user);
  }

  @Patch(':id')
  @ApiOkResponse()
  @ApiErrors(404)
  @ApiOperation({ summary: 'Update general fields (not the stage). Only admins can change ownerId.' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDealDto, @CurrentUser() user: AuthUser) {
    return this.deals.update(id, dto, user);
  }

  @Patch(':id/stage')
  @ApiOkResponse()
  @ApiErrors(404)
  @ApiOperation({ summary: 'Move the deal to another stage (history row + closedAt + optional note, one transaction)' })
  changeStage(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ChangeStageDto, @CurrentUser() user: AuthUser) {
    return this.deals.changeStage(id, dto, user);
  }

  @Post(':id/archive') @HttpCode(200)
  @ApiOkResponse()
  @ApiErrors(404)
  @ApiOperation({ summary: 'Archive (soft delete) a deal' })
  archive(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.deals.archive(id, user);
  }

  @Post(':id/restore') @HttpCode(200)
  @ApiOkResponse()
  @ApiErrors(404)
  @ApiOperation({ summary: 'Restore an archived deal' })
  restore(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.deals.restore(id, user);
  }
}
