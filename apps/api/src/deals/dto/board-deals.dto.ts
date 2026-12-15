import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DealStage } from '@prisma/client';
import { IsOptional, IsString, IsUUID } from 'class-validator';

export class BoardDealsDto {
  @ApiPropertyOptional({ description: 'Case-insensitive match on title' })
  @IsOptional() @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'Admin only - reps always see just their own deals' })
  @IsOptional() @IsUUID()
  ownerId?: string;
}

class IdNameDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
}

export class BoardCardDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ example: 12500.5 }) value!: number;
  @ApiProperty({ enum: DealStage }) stage!: DealStage;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) expectedCloseDate!: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) closedAt!: string | null;
  @ApiProperty({ type: IdNameDto }) lead!: IdNameDto;
  @ApiProperty({ type: IdNameDto, nullable: true }) company!: IdNameDto | null;
  @ApiProperty({ type: IdNameDto }) owner!: IdNameDto;
}

export class BoardColumnDto {
  @ApiProperty({ enum: DealStage }) stage!: DealStage;
  @ApiProperty({ description: 'Open stages: all open, non-archived deals in the stage. Won/Lost: deals closed in the last 90 days.' })
  count!: number;
  @ApiProperty({ description: 'Sum of the values of the deals counted in `count` (not just the cards returned)', example: 48000 })
  totalValue!: number;
  @ApiProperty({ type: [BoardCardDto], description: 'Open stages: up to 50, most recently updated first. Won/Lost: up to 20, most recently closed first.' })
  deals!: BoardCardDto[];
}

export class BoardResponseDto {
  @ApiProperty({ type: [BoardColumnDto], description: 'Always 6 columns in pipeline order: New opportunity, In discussion, Proposal, Negotiation, Won, Lost' })
  columns!: BoardColumnDto[];
}
