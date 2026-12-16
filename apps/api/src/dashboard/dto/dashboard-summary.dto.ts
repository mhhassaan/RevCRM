import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DealStage, LeadStatus } from '@prisma/client';

// Response shapes, used for Swagger docs and as the service's return type.

export class RangeDto {
  @ApiProperty({ example: '2025-06-01' }) from!: string;
  @ApiProperty({ example: '2025-06-30', description: 'Inclusive' }) to!: string;
}

export class LeadsSummaryDto {
  @ApiProperty({ description: 'SNAPSHOT: all non-archived leads right now' }) total!: number;
  @ApiProperty({
    description: 'SNAPSHOT: count per status; every status is present (0 if none)',
    example: { NEW: 4, CONTACTED: 3, QUALIFIED: 2, CONVERTED: 1, LOST: 0 },
    type: 'object', additionalProperties: { type: 'number' },
  })
  byStatus!: Record<LeadStatus, number>;
  @ApiProperty({ description: 'IN RANGE: leads created within the date range' }) newInRange!: number;
}

export class StageSummaryDto {
  @ApiProperty({ enum: DealStage }) stage!: DealStage;
  @ApiProperty() count!: number;
  @ApiProperty() value!: number;
}

export class DealsSummaryDto {
  @ApiProperty({ description: 'SNAPSHOT: deals not WON/LOST' }) openCount!: number;
  @ApiProperty({ description: 'SNAPSHOT: sum of open deal values' }) openValue!: number;
  @ApiProperty({ type: [StageSummaryDto], description: 'SNAPSHOT: the 4 open stages (zeros included)' }) byStage!: StageSummaryDto[];
  @ApiProperty({ description: 'IN RANGE: deals WON with closedAt in range' }) wonCount!: number;
  @ApiProperty({ description: 'IN RANGE: value of those deals' }) wonValue!: number;
  @ApiProperty({ description: 'IN RANGE: deals LOST with closedAt in range' }) lostCount!: number;
  @ApiProperty({ nullable: true, type: Number, description: 'IN RANGE: won / (won + lost), 0..1; null when nothing closed' }) winRate!: number | null;
}

export class TasksSummaryDto {
  @ApiProperty({ description: 'SNAPSHOT: PENDING tasks' }) pending!: number;
  @ApiProperty({ description: 'SNAPSHOT: PENDING tasks whose due date has passed' }) overdue!: number;
  @ApiProperty({ description: 'SNAPSHOT: PENDING tasks due today (a day in the workspace time zone)' }) dueToday!: number;
  @ApiProperty({ description: 'IN RANGE: tasks completed (completedAt) within the range' }) completedInRange!: number;
}

export class RepSummaryDto {
  @ApiProperty({ nullable: true, type: String, description: 'null = the "Unassigned" row (leads without an owner)' }) userId!: string | null;
  @ApiProperty() name!: string;
  @ApiProperty() isActive!: boolean;
  @ApiProperty() leads!: number;
  @ApiProperty() openDeals!: number;
  @ApiProperty() openValue!: number;
  @ApiProperty({ description: 'IN RANGE' }) wonValue!: number;
  @ApiProperty() pendingTasks!: number;
  @ApiProperty() overdueTasks!: number;
}

export class DashboardSummaryDto {
  @ApiProperty({ type: RangeDto }) range!: RangeDto;
  @ApiProperty({ enum: ['all', 'owner', 'personal'], description: 'all = admin overall; owner = admin filtered to one rep; personal = a sales rep\'s own data' })
  scope!: 'all' | 'owner' | 'personal';
  @ApiPropertyOptional({ nullable: true, type: String }) ownerId!: string | null;
  @ApiProperty({ type: LeadsSummaryDto }) leads!: LeadsSummaryDto;
  @ApiProperty({ type: DealsSummaryDto }) deals!: DealsSummaryDto;
  @ApiProperty({ type: TasksSummaryDto }) tasks!: TasksSummaryDto;
  @ApiProperty({ type: [RepSummaryDto], description: 'Admin: every sales rep (+ Unassigned row when relevant). Rep: just yourself' })
  reps!: RepSummaryDto[];
}
