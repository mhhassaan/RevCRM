import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { Trim, TrimOrNull } from '../../common/transforms/transforms';
import { IsCrmDate } from '../../common/validators/crm-date';

export class CreateTaskDto {
  @ApiProperty({ example: 'Send proposal' })
  @Trim() @IsString() @IsNotEmpty() @MaxLength(200)
  title!: string;

  @ApiPropertyOptional({ nullable: true }) @TrimOrNull() @IsOptional() @IsString() @MaxLength(5000)
  description?: string | null;

  @ApiProperty({ example: '2026-12-20T09:00:00.000Z', description: 'YYYY-MM-DD or ISO date-time with offset, years 1900-2100' })
  @IsCrmDate()
  dueDate!: string;

  @ApiPropertyOptional({ description: 'Admin only. Reps may omit it or send their own id.' })
  @IsOptional() @IsUUID()
  assigneeId?: string;

  // At least one of the three links is required; the service checks it (and the DB has a CHECK too)
  @ApiPropertyOptional({ description: 'Lead this task is about (must be accessible to you)' })
  @IsOptional() @IsUUID()
  leadId?: string;

  @ApiPropertyOptional({ description: 'Deal this task is about (must be accessible to you)' })
  @IsOptional() @IsUUID()
  dealId?: string;

  @ApiPropertyOptional({ description: 'Contact this task is about' })
  @IsOptional() @IsUUID()
  contactId?: string;
}
