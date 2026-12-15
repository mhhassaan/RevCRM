import { OmitType } from '@nestjs/swagger';
import { ListCompaniesDto } from './list-companies.dto';

/** Same filters and sorting as the list, without paging. */
export class ExportCompaniesDto extends OmitType(ListCompaniesDto, ['page', 'pageSize'] as const) {}
