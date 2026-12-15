import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CompaniesService } from './companies.service';
import { CreateCompanyDto, UpdateCompanyDto } from './dto/create-company.dto';
import { ListCompaniesDto } from './dto/list-companies.dto';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('companies')
@ApiCookieAuth('access_token') @ApiBearerAuth()
@Controller('companies')
export class CompaniesController {
  constructor(private companies: CompaniesService) {}

  @Get()
  @ApiOperation({ summary: 'List companies (shared directory) with search, sort and pagination' })
  list(@Query() q: ListCompaniesDto) {
    return this.companies.list(q);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Company detail with contacts, leads and deals (reps see only their own leads/deals)' })
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.companies.get(id, user);
  }

  @Post()
  @ApiOperation({ summary: 'Create a company (you become its creator)' })
  create(@Body() dto: CreateCompanyDto, @CurrentUser() user: AuthUser) {
    return this.companies.create(dto, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a company (creator or admin; otherwise 403)' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCompanyDto, @CurrentUser() user: AuthUser) {
    return this.companies.update(id, dto, user);
  }

  @Post(':id/archive') @HttpCode(200)
  @ApiOperation({ summary: 'Archive a company (creator or admin)' })
  archive(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.companies.setArchived(id, user, true);
  }

  @Post(':id/restore') @HttpCode(200)
  @ApiOperation({ summary: 'Restore an archived company (creator or admin)' })
  restore(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.companies.setArchived(id, user, false);
  }
}
