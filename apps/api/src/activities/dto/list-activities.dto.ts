import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

/** Newest first always (PaginationDto's sortOrder is not used here). */
export class ListActivitiesDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Send exactly one of leadId / dealId' })
  @IsOptional() @IsUUID()
  leadId?: string;

  @ApiPropertyOptional({ description: 'Send exactly one of leadId / dealId' })
  @IsOptional() @IsUUID()
  dealId?: string;
}
