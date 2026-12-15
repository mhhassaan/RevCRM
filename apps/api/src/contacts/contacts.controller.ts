import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import { Response } from 'express';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiProduces, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ContactsService } from './contacts.service';
import { CreateContactDto, UpdateContactDto } from './dto/create-contact.dto';
import { ListContactsDto } from './dto/list-contacts.dto';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { ExportContactsDto } from './dto/export-contacts.dto';
import { EXPORT_DESCRIPTION, sendCsv } from '../common/utils/csv-export';
import { ImportCsvDto } from '../common/utils/csv-import';
import { ApiErrors } from '../common/dto/error-response.dto';

@ApiTags('contacts')
@ApiCookieAuth('access_token') @ApiBearerAuth()
@ApiErrors(400, 401)
@Controller('contacts')
export class ContactsController {
  constructor(private contacts: ContactsService) {}

  @Get('export')
  @ApiProduces('text/csv')
  @ApiOkResponse({ description: 'CSV file (text/csv; charset=utf-8, attachment)', content: { 'text/csv': { schema: { type: 'string' } } } })
  @ApiOperation({ summary: 'Export contacts as CSV (shared directory)', description: EXPORT_DESCRIPTION })
  async export(@Query() q: ExportContactsDto, @Res({ passthrough: true }) res: Response) {
    return sendCsv(res, 'contacts', await this.contacts.exportCsv(q));
  }

  @Get()
  @ApiOkResponse()
  @ApiOperation({ summary: 'List contacts (shared directory) with search, company filter and pagination' })
  list(@Query() q: ListContactsDto) {
    return this.contacts.list(q);
  }

  @Get(':id')
  @ApiOkResponse()
  @ApiErrors(404)
  @ApiOperation({ summary: 'Contact detail with company, leads and deals (reps see only their own leads/deals)' })
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.contacts.get(id, user);
  }

  @Post('import') @HttpCode(200)
  @ApiOkResponse({ description: '{ total, valid, imported, errors, warnings, columns, preview }' })
  @ApiOperation({ summary: 'Validate or import contacts from CSV text', description: 'Validate (dryRun: true) or import (dryRun: false) a CSV file sent as text. Columns are the ones the export writes (headers are case-insensitive; aliases accepted). All-or-nothing: with dryRun false, any row error means 400 and nothing is written. Max 1,000 rows and 1 MB. Row numbers are spreadsheet rows (header = 1).' })
  importCsv(@Body() dto: ImportCsvDto, @CurrentUser() user: AuthUser) {
    return this.contacts.importCsv(dto, user);
  }

  @Post()
  @ApiCreatedResponse()
  @ApiOperation({ summary: 'Create a contact (you become its creator)' })
  create(@Body() dto: CreateContactDto, @CurrentUser() user: AuthUser) {
    return this.contacts.create(dto, user);
  }

  @Patch(':id')
  @ApiOkResponse()
  @ApiErrors(403, 404)
  @ApiOperation({ summary: 'Update a contact (creator or admin; otherwise 403)' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateContactDto, @CurrentUser() user: AuthUser) {
    return this.contacts.update(id, dto, user);
  }

  @Post(':id/archive') @HttpCode(200)
  @ApiOkResponse()
  @ApiErrors(403, 404)
  @ApiOperation({ summary: 'Archive a contact (creator or admin)' })
  archive(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.contacts.setArchived(id, user, true);
  }

  @Post(':id/restore') @HttpCode(200)
  @ApiOkResponse()
  @ApiErrors(403, 404)
  @ApiOperation({ summary: 'Restore an archived contact (creator or admin)' })
  restore(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.contacts.setArchived(id, user, false);
  }
}
