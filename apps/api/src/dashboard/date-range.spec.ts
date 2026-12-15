import { BadRequestException } from '@nestjs/common';
import { resolveDateRange } from './date-range';

const NOW = new Date('2025-06-15T13:45:00.000Z');

describe('resolveDateRange', () => {
  it('defaults to the last 30 days ending today', () => {
    const r = resolveDateRange(undefined, undefined, NOW);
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
  ])('rejects invalid date %s / %s', (from, to) => {
    expect(() => resolveDateRange(from, to, NOW)).toThrow(BadRequestException);
  });

  it('rejects from after to', () => {
    expect(() => resolveDateRange('2025-06-10', '2025-06-01', NOW)).toThrow('from must be on or before to');
  });
});
