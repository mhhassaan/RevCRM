import { OmitType } from '@nestjs/swagger';
import { ListDealsDto } from './list-deals.dto';

/** Same filters and sorting as the list, without paging. */
export class ExportDealsDto extends OmitType(ListDealsDto, ['page', 'pageSize'] as const) {}
