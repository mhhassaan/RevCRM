import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { LeadsService } from './leads.service';
import { CreateLeadDto } from './dto/create-lead.dto';
import { UpdateLeadDto } from './dto/update-lead.dto';
import { ListLeadsDto } from './dto/list-leads.dto';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('leads')
@ApiCookieAuth('access_token') @ApiBearerAuth()
@Controller('leads')
export class LeadsController {
  constructor(private leads: LeadsService) {}

  @Get()
  @ApiOperation({ summary: 'List leads (reps: own only). Search, filters, sort, pagination.' })
  list(@Query() q: ListLeadsDto, @CurrentUser() user: AuthUser) {
    return this.leads.list(q, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Lead detail with owner, company, contact, deals, activities and tasks (404 if not yours)' })
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.leads.get(id, user);
  }

  @Post()
  @ApiOperation({ summary: 'Create a lead. Reps own it automatically; admins may set ownerId.' })
  create(@Body() dto: CreateLeadDto, @CurrentUser() user: AuthUser) {
    return this.leads.create(dto, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a lead. Only admins can change ownerId (assign).' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLeadDto, @CurrentUser() user: AuthUser) {
    return this.leads.update(id, dto, user);
  }

  @Post(':id/archive') @HttpCode(200)
  @ApiOperation({ summary: 'Archive (soft delete) a lead' })
  archive(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.leads.archive(id, user);
  }

  @Post(':id/restore') @HttpCode(200)
  @ApiOperation({ summary: 'Restore an archived lead' })
  restore(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.leads.restore(id, user);
  }
}
