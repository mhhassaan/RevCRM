import { BadRequestException } from '@nestjs/common';
import { DateRange } from './date-range';

const DAY_MS = 86_400_000;

export type TrendBucket = 'day' | 'week' | 'month';

/** One slot of the time axis. `key` is the UNCLIPPED bucket start the database groups by (Monday for weeks, 1st for months). */
export interface BucketSlot {
  key: string; // YYYY-MM-DD
  start: string; // first day inside the range (clipped to `from`)
  end: string; // last day inside the range, inclusive (clipped to `to`)
}

export const MAX_BUCKETS = 400;
const MAX_DAY_BUCKET_RANGE = 31; // days
const MAX_WEEK_BUCKET_RANGE = 26 * 7; // days

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const dayMs = (s: string) => Date.parse(`${s}T00:00:00.000Z`);

/** day when the range is <= 31 days, week when <= 26 weeks, else month. */
export function pickBucket(range: Pick<DateRange, 'from' | 'to'>): TrendBucket {
  const days = Math.round((dayMs(range.to) - dayMs(range.from)) / DAY_MS) + 1;
  return days <= MAX_DAY_BUCKET_RANGE ? 'day' : days <= MAX_WEEK_BUCKET_RANGE ? 'week' : 'month';
}

/** The unclipped start of the bucket (UTC) that contains `ms`. Weeks start on Monday (ISO). */
function bucketStart(ms: number, bucket: TrendBucket): number {
  if (bucket === 'day') return ms;
  const d = new Date(ms);
  if (bucket === 'week') return ms - ((d.getUTCDay() + 6) % 7) * DAY_MS;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
}
function nextBucketStart(ms: number, bucket: TrendBucket): number {
  if (bucket === 'day') return ms + DAY_MS;
  if (bucket === 'week') return ms + 7 * DAY_MS;
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
}

/** Every bucket of the range in order, with no gaps; the first and last are clipped to the range edges. */
export function buildBuckets(range: Pick<DateRange, 'from' | 'to'>): { bucket: TrendBucket; slots: BucketSlot[] } {
  const bucket = pickBucket(range);
  const from = dayMs(range.from);
  const to = dayMs(range.to);
  const slots: BucketSlot[] = [];
  for (let s = bucketStart(from, bucket); s <= to; s = nextBucketStart(s, bucket)) {
    if (slots.length >= MAX_BUCKETS) throw new BadRequestException('Date range is too long for a trend chart');
    const lastDay = nextBucketStart(s, bucket) - DAY_MS;
    slots.push({ key: isoDay(s), start: isoDay(Math.max(s, from)), end: isoDay(Math.min(lastDay, to)) });
  }
  return { bucket, slots };
}
