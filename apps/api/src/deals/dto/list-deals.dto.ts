import { ApiPropertyOptional } from '@nestjs/swagger';
import { DealStage } from '@prisma/client';
import { IsBoolean, IsEnum, IsIn, IsOptional, IsString, IsUUID } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { ToBoolean } from '../../common/transforms/transforms';

export const DEAL_SORT_FIELDS = ['createdAt', 'value', 'expectedCloseDate', 'title', 'stage'] as const;

export class ListDealsDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Case-insensitive match on title' })
  @IsOptional() @IsString()
  search?: string;

  @ApiPropertyOptional({ enum: DealStage }) @IsOptional() @IsEnum(DealStage)
  stage?: DealStage;

  @ApiPropertyOptional({ description: 'Admin only - reps always see just their own deals' })
  @IsOptional() @IsUUID()
  ownerId?: string;

  @ApiPropertyOptional() @IsOptional() @IsUUID()
  leadId?: string;

  @ApiPropertyOptional() @IsOptional() @IsUUID()
  companyId?: string;

  @ApiPropertyOptional({ default: false, description: 'Include archived deals' })
  @ToBoolean() @IsOptional() @IsBoolean()
  includeArchived?: boolean;

  @ApiPropertyOptional({ enum: DEAL_SORT_FIELDS, default: 'createdAt' })
  @IsOptional() @IsIn(DEAL_SORT_FIELDS)
  sortBy: (typeof DEAL_SORT_FIELDS)[number] = 'createdAt';
}
