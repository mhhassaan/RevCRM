import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';
import { IsCrmDate } from '../../common/validators/crm-date';

export class DashboardQueryDto {
  @ApiPropertyOptional({ example: '2025-06-01', description: 'Range start (YYYY-MM-DD, a day in the workspace time zone). Default: 29 days before `to`' })
  @IsOptional() @IsCrmDate({ dateOnly: true })
  from?: string;

  @ApiPropertyOptional({ example: '2025-06-30', description: 'Range end, inclusive through end of day (YYYY-MM-DD, a day in the workspace time zone). Default: today' })
  @IsOptional() @IsCrmDate({ dateOnly: true })
  to?: string;

  @ApiPropertyOptional({ description: 'Admin only: show one rep\'s numbers. Ignored (forced to yourself) for sales reps' })
  @IsOptional() @IsUUID()
  ownerId?: string;
}
