import { BadRequestException } from '@nestjs/common';
import { resolveDateRange } from './date-range';

const NOW = new Date('2025-06-15T13:45:00.000Z');
const UTC_ZONE = 'UTC';

describe('resolveDateRange', () => {
  it('defaults to the last 30 days ending today', () => {
    const r = resolveDateRange(undefined, undefined, NOW, UTC_ZONE);
    expect(r.from).toBe('2025-05-17');
    expect(r.to).toBe('2025-06-15');
    expect(r.start.toISOString()).toBe('2025-05-17T00:00:00.000Z');
  });

  it('makes `to` inclusive through the end of that day', () => {
    const r = resolveDateRange('2025-06-01', '2025-06-10', NOW);
    expect(r.start.toISOString()).toBe('2025-06-01T00:00:00.000Z');
    expect(r.endExclusive.toISOString()).toBe('2025-06-11T00:00:00.000Z');
  });

  it('accepts a single-day range (from = to)', () => {
    const r = resolveDateRange('2025-06-01', '2025-06-01', NOW);
    expect(r.endExclusive.getTime() - r.start.getTime()).toBe(86_400_000);
  });

  it('fills in the missing side', () => {
    expect(resolveDateRange('2025-06-01', undefined, NOW).to).toBe('2025-06-15');
    expect(resolveDateRange(undefined, '2025-06-30', NOW).from).toBe('2025-06-01');
  });

  it.each([
    ['2025-13-01', undefined], ['2025-02-30', undefined], ['yesterday', undefined],
    ['2025-6-1', undefined], [undefined, 'nope'], ['2025-06-01T00:00:00Z', undefined],
    ['0000-01-01', undefined], ['1899-12-31', undefined], [undefined, '9999-12-31'], [undefined, '2101-01-01'],
  ])('rejects invalid date %s / %s', (from, to) => {
    expect(() => resolveDateRange(from, to, NOW)).toThrow(BadRequestException);
  });

  it('rejects from after to', () => {
    expect(() => resolveDateRange('2025-06-10', '2025-06-01', NOW)).toThrow('from must be on or before to');
  });

  describe('in the workspace time zone', () => {
    const KHI = 'Asia/Karachi';

    it('range edges are local midnights (Karachi +5)', () => {
      const r = resolveDateRange('2025-06-01', '2025-06-10', NOW, KHI);
      expect(r.start.toISOString()).toBe('2025-05-31T19:00:00.000Z');
      expect(r.endExclusive.toISOString()).toBe('2025-06-10T19:00:00.000Z');
    });

    it('"today" is the local day: 21:30Z is already tomorrow in Karachi', () => {
      const lateNight = new Date('2025-06-15T21:30:00.000Z');
      expect(resolveDateRange(undefined, undefined, lateNight, UTC_ZONE).to).toBe('2025-06-15');
      const r = resolveDateRange(undefined, undefined, lateNight, KHI);
      expect(r.to).toBe('2025-06-16');
      expect(r.from).toBe('2025-05-18');
    });

    it('a lead created at 21:30Z on 4 March belongs to 5 March only', () => {
      const created = new Date('2026-03-04T21:30:00.000Z').getTime();
      const inRange = (day: string) => {
        const r = resolveDateRange(day, day, NOW, KHI);
        return created >= r.start.getTime() && created < r.endExclusive.getTime();
      };
      expect(inRange('2026-03-05')).toBe(true);
      expect(inRange('2026-03-04')).toBe(false);
    });

    it('a DST day is 23 hours long in New York', () => {
      const r = resolveDateRange('2026-03-08', '2026-03-08', NOW, 'America/New_York');
      expect(r.endExclusive.getTime() - r.start.getTime()).toBe(23 * 3_600_000);
    });

    it('still rejects invalid input', () => {
      expect(() => resolveDateRange('2025-02-30', undefined, NOW, KHI)).toThrow(BadRequestException);
    });
  });
});
