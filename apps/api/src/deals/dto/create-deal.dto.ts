import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DealStage } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { Trim } from '../../common/transforms/transforms';
import { IsCrmDate } from '../../common/validators/crm-date';

export class CreateDealDto {
  @ApiProperty({ example: 'Acme - Annual support' })
  @Trim() @IsString() @IsNotEmpty() @MaxLength(200)
  title!: string;

  @ApiProperty({ example: 12500.5, minimum: 0, description: 'Deal value, >= 0, at most 2 decimals' })
  // Decimal(12,2) in the database => max 9,999,999,999.99 (otherwise Postgres would overflow with a 500)
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(9_999_999_999.99)
  value!: number;

  @ApiPropertyOptional({ example: '2026-12-31', nullable: true })
  @IsOptional() @IsCrmDate()
  expectedCloseDate?: string | null;

  @ApiPropertyOptional({ enum: DealStage, default: DealStage.NEW_OPPORTUNITY })
  @IsOptional() @IsEnum(DealStage)
  stage?: DealStage;

  @ApiProperty({ description: 'The lead this deal belongs to (must be one you can access)' })
  @IsUUID()
  leadId!: string;

  @ApiPropertyOptional({ description: 'Defaults to the lead\'s company', nullable: true })
  @IsOptional() @IsUUID()
  companyId?: string | null;

  @ApiPropertyOptional({ description: 'Defaults to the lead\'s contact', nullable: true })
  @IsOptional() @IsUUID()
  contactId?: string | null;

  @ApiPropertyOptional({ description: 'Admin only. Reps may omit it or send their own id.' })
  @IsOptional() @IsUUID()
  ownerId?: string;
}
