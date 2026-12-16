import { ApiPropertyOptional } from '@nestjs/swagger';
import { LeadSource, LeadStatus, Priority } from '@prisma/client';
import { IsBoolean, IsEnum, IsIn, IsOptional, IsString, IsUUID } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { ToBoolean } from '../../common/transforms/transforms';

export const LEAD_SORT_FIELDS = ['createdAt', 'updatedAt', 'name', 'status', 'priority'] as const;

export const FOLLOW_UP_FILTERS = ['overdue', 'due_week', 'none'] as const;

export class ListLeadsDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Case-insensitive match on name, email, phone, company name (typed or linked)' })
  @IsOptional() @IsString()
  search?: string;

  @ApiPropertyOptional({ enum: LeadStatus }) @IsOptional() @IsEnum(LeadStatus)
  status?: LeadStatus;

  @ApiPropertyOptional({ enum: LeadSource }) @IsOptional() @IsEnum(LeadSource)
  source?: LeadSource;

  @ApiPropertyOptional({ enum: Priority }) @IsOptional() @IsEnum(Priority)
  priority?: Priority;

  @ApiPropertyOptional({
    enum: FOLLOW_UP_FILTERS,
    description: 'Pending tasks linked to the lead: overdue = one is past due, due_week = one is due in the next 7 days, none = no pending task.',
  })
  @IsOptional() @IsIn(FOLLOW_UP_FILTERS)
  followUp?: (typeof FOLLOW_UP_FILTERS)[number];

  @ApiPropertyOptional({ description: 'Admin only - reps always see just their own leads' })
  @IsOptional() @IsUUID()
  ownerId?: string;

  @ApiPropertyOptional({ default: false, description: 'Include archived leads' })
  @ToBoolean() @IsOptional() @IsBoolean()
  includeArchived?: boolean;

  @ApiPropertyOptional({ enum: LEAD_SORT_FIELDS, default: 'createdAt' })
  @IsOptional() @IsIn(LEAD_SORT_FIELDS)
  sortBy: (typeof LEAD_SORT_FIELDS)[number] = 'createdAt';
}
