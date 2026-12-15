import { OmitType } from '@nestjs/swagger';
import { ListLeadsDto } from './list-leads.dto';

/** Same filters and sorting as the list, without paging. */
export class ExportLeadsDto extends OmitType(ListLeadsDto, ['page', 'pageSize'] as const) {}
