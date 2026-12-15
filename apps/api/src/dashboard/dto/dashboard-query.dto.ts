import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID } from 'class-validator';

export class DashboardQueryDto {
  // Only the shape is checked here; resolveDateRange() does the strict calendar validation
  @ApiPropertyOptional({ example: '2025-06-01', description: 'Range start (YYYY-MM-DD, UTC). Default: 29 days before `to`' })
  @IsOptional() @IsString()
  from?: string;

  @ApiPropertyOptional({ example: '2025-06-30', description: 'Range end, inclusive through end of day (YYYY-MM-DD, UTC). Default: today' })
  @IsOptional() @IsString()
  to?: string;

  @ApiPropertyOptional({ description: 'Admin only: show one rep\'s numbers. Ignored (forced to yourself) for sales reps' })
  @IsOptional() @IsUUID()
  ownerId?: string;
}
