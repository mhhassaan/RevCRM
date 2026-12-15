import { OmitType } from '@nestjs/swagger';
import { ListTasksDto } from './list-tasks.dto';

/** Same filters and sorting as the list, without paging. */
export class ExportTasksDto extends OmitType(ListTasksDto, ['page', 'pageSize'] as const) {}
