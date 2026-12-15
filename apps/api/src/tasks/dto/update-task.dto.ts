import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { TaskStatus } from '@prisma/client';
import { IsEnum, IsOptional } from 'class-validator';
import { CreateTaskDto } from './create-task.dto';

/** Links (lead/deal/contact) are fixed after creation; everything else is optional. */
export class UpdateTaskDto extends PartialType(OmitType(CreateTaskDto, ['leadId', 'dealId', 'contactId'] as const)) {
  @ApiPropertyOptional({ enum: TaskStatus, description: 'COMPLETED sets completedAt; leaving COMPLETED clears it' })
  @IsOptional() @IsEnum(TaskStatus)
  status?: TaskStatus;
}
