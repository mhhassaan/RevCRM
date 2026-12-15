import { ApiProperty } from '@nestjs/swagger';

export class TrendPointDto {
  @ApiProperty({ example: '2025-06-02', description: 'First day of the bucket inside the range (YYYY-MM-DD, UTC)' }) start!: string;
  @ApiProperty({ example: '2025-06-08', description: 'Last day of the bucket inside the range, inclusive' }) end!: string;
  @ApiProperty({ description: 'Leads created (createdAt) in the bucket, archived excluded' }) newLeads!: number;
  @ApiProperty({ description: 'Deals WON with closedAt in the bucket' }) wonCount!: number;
  @ApiProperty({ description: 'Value of those deals' }) wonValue!: number;
  @ApiProperty({ description: 'Deals LOST with closedAt in the bucket' }) lostCount!: number;
}

export class DashboardTrendsDto {
  @ApiProperty({ enum: ['day', 'week', 'month'], description: 'day when the range is <= 31 days, ISO week (Monday, UTC) when <= 26 weeks, else month' })
  bucket!: 'day' | 'week' | 'month';
  @ApiProperty({ type: [TrendPointDto], description: 'Every bucket of the range in order, zero-filled' })
  points!: TrendPointDto[];
}
