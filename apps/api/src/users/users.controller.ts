import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { ListUsersDto } from './dto/list-users.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateStatusDto } from './dto/update-status.dto';
import { Roles } from '../common/decorators/roles.decorator';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { ApiErrors } from '../common/dto/error-response.dto';

@ApiTags('users')
@ApiCookieAuth('access_token') @ApiBearerAuth()
@ApiErrors(400, 401)
@Controller('users')
export class UsersController {
  constructor(private users: UsersService) {}

  // Declared before ':id' routes so "options" is never parsed as an id
  @Get('options')
  @ApiOkResponse()
  @ApiOperation({ summary: 'Active users {id,name,role} for dropdowns (any signed-in user)' })
  options() {
    return this.users.options();
  }

  @Get() @Roles(Role.ADMIN)
  @ApiOkResponse()
  @ApiErrors(403)
  @ApiOperation({ summary: 'List users (admin)' })
  list(@Query() q: ListUsersDto) {
    return this.users.list(q);
  }

  @Post() @Roles(Role.ADMIN)
  @ApiCreatedResponse()
  @ApiErrors(403, 409)
  @ApiOperation({ summary: 'Create a sales user (admin)' })
  create(@Body() dto: CreateUserDto) {
    return this.users.create(dto);
  }

  @Patch(':id') @Roles(Role.ADMIN)
  @ApiOkResponse()
  @ApiErrors(403, 404)
  @ApiOperation({ summary: 'Update name/role (admin)' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto) {
    return this.users.update(id, dto);
  }

  @Patch(':id/status') @Roles(Role.ADMIN)
  @ApiOkResponse()
  @ApiErrors(403, 404)
  @ApiOperation({ summary: 'Activate/deactivate a user (admin; not yourself)' })
  setStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStatusDto, @CurrentUser() me: AuthUser) {
    return this.users.setStatus(id, dto.isActive, me.id);
  }
}
