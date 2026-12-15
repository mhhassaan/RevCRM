import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DealStage } from '@prisma/client';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { TrimOrNull } from '../../common/transforms/transforms';

export class ChangeStageDto {
  @ApiProperty({ enum: DealStage })
  @IsEnum(DealStage)
  stage!: DealStage;

  @ApiPropertyOptional({ description: 'Optional note, saved as an activity on the deal', maxLength: 5000 })
  @TrimOrNull() @IsOptional() @IsString() @MaxLength(5000)
  note?: string | null;
}
