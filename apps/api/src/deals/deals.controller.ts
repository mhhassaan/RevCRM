import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import { Response } from 'express';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiProduces, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { DealsService } from './deals.service';
import { ChangeStageDto } from './dto/change-stage.dto';
import { CreateDealDto } from './dto/create-deal.dto';
import { BoardDealsDto, BoardResponseDto } from './dto/board-deals.dto';
import { ListDealsDto } from './dto/list-deals.dto';
import { UpdateDealDto } from './dto/update-deal.dto';
import { ExportDealsDto } from './dto/export-deals.dto';
import { EXPORT_DESCRIPTION, sendCsv } from '../common/utils/csv-export';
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

  // Declared before ':id' so "board" / "export" are not parsed as ids
  @Get('board')
  @ApiOkResponse({ type: BoardResponseDto })
  @ApiOperation({
    summary: 'Kanban board: deals grouped by stage (reps: own only)',
    description:
      'Always 6 columns in pipeline order. Open stages: all open non-archived deals (count / totalValue) and the 50 most recently updated as cards. ' +
      'Won / Lost: only deals closed in the last 90 days (count / totalValue cover exactly those) and the 20 most recently closed as cards. ' +
      'Archived deals are excluded. Move a card with PATCH /deals/{id}/stage.',
  })
  board(@Query() q: BoardDealsDto, @CurrentUser() user: AuthUser) {
    return this.deals.board(q, user);
  }

  @Get('export')
  @ApiProduces('text/csv')
  @ApiOkResponse({ description: 'CSV file (text/csv; charset=utf-8, attachment)', content: { 'text/csv': { schema: { type: 'string' } } } })
  @ApiOperation({ summary: 'Export deals as CSV (reps: own only)', description: EXPORT_DESCRIPTION })
  async export(@Query() q: ExportDealsDto, @CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    return sendCsv(res, 'deals', await this.deals.exportCsv(q, user));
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
  @ApiOperation({
    summary: 'Move the deal to another stage (history row + closedAt + optional note, one transaction)',
    description:
      'The deal row is locked while it changes, so simultaneous moves run one after the other. ' +
      'Sending the stage the deal is already in is a no-op: 200, the deal unchanged, no history row; a note sent with it is saved as a plain note.',
  })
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
