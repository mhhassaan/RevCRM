import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { Trim } from '../../common/transforms/transforms';

export enum EmailPurpose { INTRO = 'INTRO', FOLLOW_UP = 'FOLLOW_UP', PROPOSAL = 'PROPOSAL', CHECK_IN = 'CHECK_IN' }
export enum EmailTone { FRIENDLY = 'FRIENDLY', PROFESSIONAL = 'PROFESSIONAL', CONCISE = 'CONCISE' }

export class EmailDraftDto {
  @ApiPropertyOptional({ enum: EmailPurpose, default: EmailPurpose.FOLLOW_UP })
  @IsOptional() @IsEnum(EmailPurpose)
  purpose?: EmailPurpose;

  @ApiPropertyOptional({ enum: EmailTone, default: EmailTone.PROFESSIONAL })
  @IsOptional() @IsEnum(EmailTone)
  tone?: EmailTone;

  @ApiPropertyOptional({ maxLength: 500, description: 'Extra guidance for the draft' })
  @IsOptional() @Trim() @IsString() @MaxLength(500)
  instructions?: string;
}
