import { validateSync } from 'class-validator';
import { IsCrmDate, parseCrmDate } from './crm-date';

class Dto {
  @IsCrmDate() when?: unknown;
}
class DayDto {
  @IsCrmDate({ dateOnly: true }) day?: unknown;
}

describe('parseCrmDate', () => {
  it.each([
    '2026-12-31', '1900-01-01', '2100-12-31', '2024-02-29',
    '2026-12-31T09:00Z', '2026-12-31T09:00:00Z', '2026-12-31T09:00:00.000Z', '2026-12-31T09:00:00.5Z',
    '2026-12-31T23:00:00-05:00', '2026-12-31T09:00:00+05:30',
  ])('accepts %s', (v) => {
    expect(parseCrmDate(v)).toBeInstanceOf(Date);
  });

  it.each([
    '2026-W10', '2026-W10-1', '2026-365', '20261231', '2026-12', '2026', '2026-1-5', 'yesterday', '',
    '0000-01-01', '1899-12-31', '2101-01-01', '9999-12-31', '-000001-01-01',
    '2026-02-30', '2026-02-29', '2026-13-01', '2026-00-10', '2026-04-31',
    '2026-12-31T09:00:00', '2026-12-31 09:00:00Z', '2026-12-31T24:00:00Z', '2026-12-31T09:60:00Z',
    '2026-12-31T09:00:60Z', '2026-12-31T09:00:00+24:00', '2026-12-31T09Z', '2026-02-30T09:00:00Z',
  ])('rejects %s', (v) => {
    expect(parseCrmDate(v)).toBeNull();
  });

  it('rejects values that are not strings', () => {
    expect(parseCrmDate(20261231)).toBeNull();
    expect(parseCrmDate(null)).toBeNull();
    expect(parseCrmDate(new Date())).toBeNull();
  });

  it('dateOnly refuses a date-time', () => {
    expect(parseCrmDate('2026-12-31', { dateOnly: true })).toBeInstanceOf(Date);
    expect(parseCrmDate('2026-12-31T09:00:00Z', { dateOnly: true })).toBeNull();
  });

  it('reads a plain day as UTC midnight', () => {
    expect(parseCrmDate('2026-12-31')!.toISOString()).toBe('2026-12-31T00:00:00.000Z');
  });
});

describe('IsCrmDate', () => {
  it('gives a clear message', () => {
    const dto = Object.assign(new Dto(), { when: '2026-W10' });
    expect(validateSync(dto)[0].constraints!.isCrmDate).toContain('when must be a valid date');
  });
  it('passes a good value and fails a missing one', () => {
    expect(validateSync(Object.assign(new Dto(), { when: '2026-12-31' }))).toHaveLength(0);
    expect(validateSync(new Dto())).toHaveLength(1);
  });
  it('dateOnly message names the format', () => {
    const dto = Object.assign(new DayDto(), { day: '2026-12-31T00:00:00Z' });
    expect(validateSync(dto)[0].constraints!.isCrmDate).toContain('YYYY-MM-DD');
  });
});
