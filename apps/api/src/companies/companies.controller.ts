import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import { Response } from 'express';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiProduces, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CompaniesService } from './companies.service';
import { CreateCompanyDto, UpdateCompanyDto } from './dto/create-company.dto';
import { ListCompaniesDto } from './dto/list-companies.dto';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { ExportCompaniesDto } from './dto/export-companies.dto';
import { EXPORT_DESCRIPTION, sendCsv } from '../common/utils/csv-export';
import { ImportCsvDto } from '../common/utils/csv-import';
import { ApiErrors } from '../common/dto/error-response.dto';

@ApiTags('companies')
@ApiCookieAuth('access_token') @ApiBearerAuth()
@ApiErrors(400, 401)
@Controller('companies')
export class CompaniesController {
  constructor(private companies: CompaniesService) {}

  @Get('export')
  @ApiProduces('text/csv')
  @ApiOkResponse({ description: 'CSV file (text/csv; charset=utf-8, attachment)', content: { 'text/csv': { schema: { type: 'string' } } } })
  @ApiOperation({ summary: 'Export companies as CSV (shared directory)', description: EXPORT_DESCRIPTION })
  async export(@Query() q: ExportCompaniesDto, @Res({ passthrough: true }) res: Response) {
    return sendCsv(res, 'companies', await this.companies.exportCsv(q));
  }

  @Get()
  @ApiOkResponse()
  @ApiOperation({ summary: 'List companies (shared directory) with search, sort and pagination' })
  list(@Query() q: ListCompaniesDto) {
    return this.companies.list(q);
  }

  @Get(':id')
  @ApiOkResponse()
  @ApiErrors(404)
  @ApiOperation({ summary: 'Company detail with contacts, leads and deals (reps see only their own leads/deals)' })
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.companies.get(id, user);
  }

  @Post('import') @HttpCode(200)
  @ApiOkResponse({ description: '{ total, valid, imported, errors, warnings, columns, preview }' })
  @ApiOperation({ summary: 'Validate or import companies from CSV text', description: 'Validate (dryRun: true) or import (dryRun: false) a CSV file sent as text. Columns are the ones the export writes (headers are case-insensitive; aliases accepted). All-or-nothing: with dryRun false, any row error means 400 and nothing is written. Max 1,000 rows and 1 MB. Row numbers are spreadsheet rows (header = 1).' })
  importCsv(@Body() dto: ImportCsvDto, @CurrentUser() user: AuthUser) {
    return this.companies.importCsv(dto, user);
  }

  @Post()
  @ApiCreatedResponse()
  @ApiOperation({ summary: 'Create a company (you become its creator)' })
  create(@Body() dto: CreateCompanyDto, @CurrentUser() user: AuthUser) {
    return this.companies.create(dto, user);
  }

  @Patch(':id')
  @ApiOkResponse()
  @ApiErrors(403, 404)
  @ApiOperation({ summary: 'Update a company (creator or admin; otherwise 403)' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCompanyDto, @CurrentUser() user: AuthUser) {
    return this.companies.update(id, dto, user);
  }

  @Post(':id/archive') @HttpCode(200)
  @ApiOkResponse()
  @ApiErrors(403, 404)
  @ApiOperation({ summary: 'Archive a company (creator or admin)' })
  archive(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.companies.setArchived(id, user, true);
  }

  @Post(':id/restore') @HttpCode(200)
  @ApiOkResponse()
  @ApiErrors(403, 404)
  @ApiOperation({ summary: 'Restore an archived company (creator or admin)' })
  restore(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.companies.setArchived(id, user, false);
  }
}
