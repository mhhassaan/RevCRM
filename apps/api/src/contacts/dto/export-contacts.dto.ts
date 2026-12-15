import { OmitType } from '@nestjs/swagger';
import { ListContactsDto } from './list-contacts.dto';

/** Same filters and sorting as the list, without paging. */
export class ExportContactsDto extends OmitType(ListContactsDto, ['page', 'pageSize'] as const) {}
