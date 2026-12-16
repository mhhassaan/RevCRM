import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { ToBoolean } from '../../common/transforms/transforms';

export const COMPANY_SORT_FIELDS = ['createdAt', 'updatedAt', 'name'] as const;

export class ListCompaniesDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Case-insensitive match on name, website or industry' })
  @IsOptional() @IsString()
  search?: string;

  @ApiPropertyOptional({ default: false }) @ToBoolean() @IsOptional() @IsBoolean()
  includeArchived?: boolean;

  @ApiPropertyOptional({ enum: COMPANY_SORT_FIELDS, default: 'name' })
  @IsOptional() @IsIn(COMPANY_SORT_FIELDS)
  sortBy: (typeof COMPANY_SORT_FIELDS)[number] = 'name';

  // Directory lists read best A-Z, so default the order to ascending here
  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'asc' })
  @IsOptional() @IsIn(['asc', 'desc'])
  sortOrder: 'asc' | 'desc' = 'asc';
}
