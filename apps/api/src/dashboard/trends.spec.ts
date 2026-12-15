import { BadRequestException } from '@nestjs/common';
import { resolveDateRange } from './date-range';
import { buildBuckets, pickBucket } from './trends';

const NOW = new Date('2025-06-15T13:45:00.000Z'); // a Sunday
const build = (from: string, to: string) => buildBuckets(resolveDateRange(from, to, NOW));

describe('pickBucket', () => {
  it.each([
    ['2025-06-01', '2025-06-01', 'day'],
    ['2025-05-15', '2025-06-14', 'day'], // 31 days
    ['2025-05-14', '2025-06-14', 'week'], // 32 days
    ['2025-01-01', '2025-06-30', 'week'], // 181 days
    ['2025-01-01', '2025-07-01', 'week'], // 182 days = 26 weeks
    ['2025-01-01', '2025-07-02', 'month'], // 183 days
  ])('%s..%s -> %s', (from, to, expected) => {
    expect(pickBucket({ from, to })).toBe(expected);
  });
});

describe('buildBuckets', () => {
  it('day: one slot per day, none missing, in order', () => {
    const { bucket, slots } = build('2025-02-27', '2025-03-02'); // crosses a month end, non leap year
    expect(bucket).toBe('day');
    expect(slots.map((s) => s.key)).toEqual(['2025-02-27', '2025-02-28', '2025-03-01', '2025-03-02']);
    expect(slots.every((s) => s.start === s.key && s.end === s.key)).toBe(true);
  });

  it('day: a single-day range gives one slot, a leap day is included', () => {
    expect(build('2025-06-01', '2025-06-01').slots).toHaveLength(1);
    expect(build('2024-02-28', '2024-03-01').slots.map((s) => s.key)).toEqual(['2024-02-28', '2024-02-29', '2024-03-01']);
  });

  it('week: Monday start, edge buckets clipped to the range', () => {
    // 2025-04-02 is a Wednesday, 2025-06-15 a Sunday
    const { bucket, slots } = build('2025-04-02', '2025-06-15');
    expect(bucket).toBe('week');
    expect(slots[0]).toEqual({ key: '2025-03-31', start: '2025-04-02', end: '2025-04-06' });
    expect(slots[1]).toEqual({ key: '2025-04-07', start: '2025-04-07', end: '2025-04-13' });
    expect(slots.at(-1)).toEqual({ key: '2025-06-09', start: '2025-06-09', end: '2025-06-15' });
    expect(slots).toHaveLength(11);
  });

  it('week: a range ending mid-week clips the last bucket; Sunday belongs to the week before', () => {
    const { slots } = build('2025-05-04', '2025-06-18'); // from is a Sunday, to a Wednesday
    expect(slots[0]).toEqual({ key: '2025-04-28', start: '2025-05-04', end: '2025-05-04' });
    expect(slots.at(-1)).toEqual({ key: '2025-06-16', start: '2025-06-16', end: '2025-06-18' });
  });

  it('week: buckets are contiguous and cover every day exactly once', () => {
    const { slots } = build('2025-01-03', '2025-06-20');
    for (let i = 1; i < slots.length; i++) {
      const prevEnd = Date.parse(`${slots[i - 1].end}T00:00:00Z`);
      expect(Date.parse(`${slots[i].start}T00:00:00Z`) - prevEnd).toBe(86_400_000);
    }
  });

  it('month: first-of-month keys, clipped edges, spans a year boundary', () => {
    const { bucket, slots } = build('2024-11-15', '2025-06-10');
    expect(bucket).toBe('month');
    expect(slots).toEqual([
      { key: '2024-11-01', start: '2024-11-15', end: '2024-11-30' },
      { key: '2024-12-01', start: '2024-12-01', end: '2024-12-31' },
      { key: '2025-01-01', start: '2025-01-01', end: '2025-01-31' },
      { key: '2025-02-01', start: '2025-02-01', end: '2025-02-28' },
      { key: '2025-03-01', start: '2025-03-01', end: '2025-03-31' },
      { key: '2025-04-01', start: '2025-04-01', end: '2025-04-30' },
      { key: '2025-05-01', start: '2025-05-01', end: '2025-05-31' },
      { key: '2025-06-01', start: '2025-06-01', end: '2025-06-10' },
    ]);
  });

  it('rejects absurdly long ranges', () => {
    expect(() => build('1900-01-01', '2025-06-15')).toThrow(BadRequestException);
  });
});
