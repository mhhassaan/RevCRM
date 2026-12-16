import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { ToBoolean } from '../../common/transforms/transforms';

export const CONTACT_SORT_FIELDS = ['createdAt', 'updatedAt', 'lastName', 'firstName'] as const;

export class ListContactsDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Case-insensitive match on first name, last name, full name ("Olivia Evans"), email, phone or company name' })
  @IsOptional() @IsString()
  search?: string;

  @ApiPropertyOptional() @IsOptional() @IsUUID()
  companyId?: string;

  @ApiPropertyOptional({ default: false }) @ToBoolean() @IsOptional() @IsBoolean()
  includeArchived?: boolean;

  @ApiPropertyOptional({ enum: CONTACT_SORT_FIELDS, default: 'lastName' })
  @IsOptional() @IsIn(CONTACT_SORT_FIELDS)
  sortBy: (typeof CONTACT_SORT_FIELDS)[number] = 'lastName';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'asc' })
  @IsOptional() @IsIn(['asc', 'desc'])
  sortOrder: 'asc' | 'desc' = 'asc';
}
