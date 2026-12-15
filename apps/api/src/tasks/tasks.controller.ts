import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import { Response } from 'express';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiProduces, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { CreateTaskDto } from './dto/create-task.dto';
import { ListTasksDto } from './dto/list-tasks.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { TasksService } from './tasks.service';
import { ExportTasksDto } from './dto/export-tasks.dto';
import { EXPORT_DESCRIPTION, sendCsv } from '../common/utils/csv-export';
import { ApiErrors } from '../common/dto/error-response.dto';

@ApiTags('tasks')
@ApiCookieAuth('access_token') @ApiBearerAuth()
@ApiErrors(400, 401)
@Controller('tasks')
export class TasksController {
  constructor(private tasks: TasksService) {}

  @Get('export')
  @ApiProduces('text/csv')
  @ApiOkResponse({ description: 'CSV file (text/csv; charset=utf-8, attachment)', content: { 'text/csv': { schema: { type: 'string' } } } })
  @ApiOperation({ summary: 'Export tasks as CSV (reps: own only)', description: EXPORT_DESCRIPTION })
  async export(@Query() q: ExportTasksDto, @CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    return sendCsv(res, 'tasks', await this.tasks.exportCsv(q, user));
  }

  @Get()
  @ApiOkResponse()
  @ApiOperation({ summary: 'List tasks (reps: assigned to me). view=upcoming|overdue|all, filters, pagination. Rows include isOverdue.' })
  list(@Query() q: ListTasksDto, @CurrentUser() user: AuthUser) {
    return this.tasks.list(q, user);
  }

  @Post()
  @ApiCreatedResponse()
  @ApiOperation({ summary: 'Create a task linked to a lead, deal and/or contact. Reps assign to themselves; admins to any active user.' })
  create(@Body() dto: CreateTaskDto, @CurrentUser() user: AuthUser) {
    return this.tasks.create(dto, user);
  }

  @Patch(':id')
  @ApiOkResponse()
  @ApiErrors(404)
  @ApiOperation({ summary: 'Update title/description/dueDate/status. Only admins can reassign. Status COMPLETED sets completedAt.' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTaskDto, @CurrentUser() user: AuthUser) {
    return this.tasks.update(id, dto, user);
  }
}
