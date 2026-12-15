import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import { Response } from 'express';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiProduces, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { LeadsService } from './leads.service';
import { CreateLeadDto } from './dto/create-lead.dto';
import { UpdateLeadDto } from './dto/update-lead.dto';
import { ListLeadsDto } from './dto/list-leads.dto';
import { ExportLeadsDto } from './dto/export-leads.dto';
import { EXPORT_DESCRIPTION, sendCsv } from '../common/utils/csv-export';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { ImportCsvDto } from '../common/utils/csv-import';
import { ApiErrors } from '../common/dto/error-response.dto';

@ApiTags('leads')
@ApiCookieAuth('access_token') @ApiBearerAuth()
@ApiErrors(400, 401)
@Controller('leads')
export class LeadsController {
  constructor(private leads: LeadsService) {}

  @Get()
  @ApiOkResponse()
  @ApiOperation({ summary: 'List leads (reps: own only). Search, filters, sort, pagination.',
    description: 'Each row has `score` ({ value, band }) and `nextFollowUp`, both computed on read. The score is not a sortable or filterable column.' })
  list(@Query() q: ListLeadsDto, @CurrentUser() user: AuthUser) {
    return this.leads.list(q, user);
  }

  // Declared before ':id' so "export" is not parsed as an id
  @Get('export')
  @ApiProduces('text/csv')
  @ApiOkResponse({ description: 'CSV file (text/csv; charset=utf-8, attachment)', content: { 'text/csv': { schema: { type: 'string' } } } })
  @ApiOperation({ summary: 'Export leads as CSV (reps: own only)', description: EXPORT_DESCRIPTION })
  async export(@Query() q: ExportLeadsDto, @CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    return sendCsv(res, 'leads', await this.leads.exportCsv(q, user));
  }

  @Get(':id')
  @ApiOkResponse()
  @ApiErrors(404)
  @ApiOperation({ summary: 'Lead detail with owner, company, contact, deals, activities, tasks, score (with factors) and nextFollowUp (404 if not yours)' })
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.leads.get(id, user);
  }

  @Post('import') @HttpCode(200)
  @ApiOkResponse({ description: '{ total, valid, imported, errors, warnings, columns, preview }' })
  @ApiOperation({ summary: 'Validate or import leads from CSV text', description: 'Validate (dryRun: true) or import (dryRun: false) a CSV file sent as text. Columns are the ones the export writes (headers are case-insensitive; aliases accepted). All-or-nothing: with dryRun false, any row error means 400 and nothing is written. Max 1,000 rows and 1 MB. Row numbers are spreadsheet rows (header = 1).' })
  importCsv(@Body() dto: ImportCsvDto, @CurrentUser() user: AuthUser) {
    return this.leads.importCsv(dto, user);
  }

  @Post()
  @ApiCreatedResponse()
  @ApiOperation({ summary: 'Create a lead. Reps own it automatically; admins may set ownerId.' })
  create(@Body() dto: CreateLeadDto, @CurrentUser() user: AuthUser) {
    return this.leads.create(dto, user);
  }

  @Patch(':id')
  @ApiOkResponse()
  @ApiErrors(404)
  @ApiOperation({ summary: 'Update a lead. Only admins can change ownerId (assign).' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLeadDto, @CurrentUser() user: AuthUser) {
    return this.leads.update(id, dto, user);
  }

  @Post(':id/archive') @HttpCode(200)
  @ApiOkResponse()
  @ApiErrors(404)
  @ApiOperation({ summary: 'Archive (soft delete) a lead' })
  archive(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.leads.archive(id, user);
  }

  @Post(':id/restore') @HttpCode(200)
  @ApiOkResponse()
  @ApiErrors(404)
  @ApiOperation({ summary: 'Restore an archived lead' })
  restore(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.leads.restore(id, user);
  }
}
