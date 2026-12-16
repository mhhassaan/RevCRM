import { ApiPropertyOptional } from '@nestjs/swagger';
import { TaskStatus } from '@prisma/client';
import { IsEnum, IsIn, IsOptional, IsUUID } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

export const TASK_SORT_FIELDS = ['dueDate', 'createdAt', 'title', 'status'] as const;
export const TASK_VIEWS = ['upcoming', 'overdue', 'open', 'all'] as const;

export class ListTasksDto extends PaginationDto {
  @ApiPropertyOptional({ enum: TaskStatus, description: 'Ignored when `view` is upcoming/overdue (those imply PENDING)' })
  @IsOptional() @IsEnum(TaskStatus)
  status?: TaskStatus;

  @ApiPropertyOptional({ description: 'Admin only - reps always see just their own tasks' })
  @IsOptional() @IsUUID()
  assigneeId?: string;

  @ApiPropertyOptional() @IsOptional() @IsUUID() leadId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() dealId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() contactId?: string;

  @ApiPropertyOptional({
    enum: TASK_VIEWS, default: 'all',
    description:
      'upcoming = PENDING and due now or later; overdue = PENDING and due in the past; open = both of those. ' +
      'These three leave out tasks on an archived lead or deal. all = every task, archived records included.',
  })
  @IsOptional() @IsIn(TASK_VIEWS)
  view: (typeof TASK_VIEWS)[number] = 'all';

  @ApiPropertyOptional({ enum: TASK_SORT_FIELDS, default: 'dueDate' })
  @IsOptional() @IsIn(TASK_SORT_FIELDS)
  sortBy: (typeof TASK_SORT_FIELDS)[number] = 'dueDate';

  // Tasks read best soonest-first, so the default differs from the other lists
  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'asc' })
  @IsOptional() @IsIn(['asc', 'desc'])
  sortOrder: 'asc' | 'desc' = 'asc';
}
