import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ActivityType } from '@prisma/client';
import { IsEnum, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { Trim } from '../../common/transforms/transforms';

export class CreateActivityDto {
  @ApiPropertyOptional({ enum: ActivityType, default: ActivityType.NOTE })
  @IsOptional() @IsEnum(ActivityType)
  type?: ActivityType;

  @ApiProperty({ minLength: 1, maxLength: 5000 })
  @Trim() @IsString() @IsNotEmpty() @MaxLength(5000)
  body!: string;

  @ApiPropertyOptional({ description: 'Parent lead. Send exactly one of leadId / dealId.' })
  @IsOptional() @IsUUID()
  leadId?: string;

  @ApiPropertyOptional({ description: 'Parent deal. Send exactly one of leadId / dealId.' })
  @IsOptional() @IsUUID()
  dealId?: string;
}
