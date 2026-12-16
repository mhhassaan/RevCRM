import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsInt, Max, Min, ValidateIf } from 'class-validator';
import { MAX_DUE_DAYS, MIN_DUE_DAYS } from '../automation-rules';

export class UpdateAutomationRuleDto {
  @ApiPropertyOptional({ description: 'Switch the rule on or off. Off: it creates nothing and is not used up.' })
  @ValidateIf((_, v) => v !== undefined) @IsBoolean() // null is rejected, not treated as "not sent"
  enabled?: boolean;

  @ApiPropertyOptional({ minimum: MIN_DUE_DAYS, maximum: MAX_DUE_DAYS, description: 'Days from the event until the task is due' })
  @ValidateIf((_, v) => v !== undefined) @IsInt() @Min(MIN_DUE_DAYS) @Max(MAX_DUE_DAYS)
  dueInDays?: number;
}
