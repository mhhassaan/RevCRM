import { LeadScoreInput, scoreBand, scoreLead } from './lead-score';

const NOW = new Date('2026-06-30T12:00:00Z');
const DAY = 86_400_000;
const base: LeadScoreInput = {
  status: 'NEW', priority: 'LOW', source: 'OTHER', createdAt: new Date(NOW.getTime() - 5 * DAY),
  activitiesLast14Days: 0, hasActivityLast30Days: false, openDealCount: 0, openDealValue: 0, overdueTaskCount: 0,
};
const run = (o: Partial<LeadScoreInput>) => scoreLead({ ...base, ...o }, NOW);
const pts = (o: Partial<LeadScoreInput>, label: string | RegExp) =>
  run(o).factors.find((f) => (typeof label === 'string' ? f.label === label : label.test(f.label)))?.points;

describe('scoreLead', () => {
  it.each([['NEW', 10], ['CONTACTED', 20], ['QUALIFIED', 30], ['CONVERTED', 35]] as const)('status %s', (status, p) => {
    expect(pts({ status }, /^Status /)).toBe(p);
  });
  it('status label reads as a sentence', () => {
    expect(run({ status: 'QUALIFIED' }).factors[0]).toEqual({ label: 'Status Qualified', points: 30 });
  });

  it.each([['HIGH', 15], ['MEDIUM', 8]] as const)('priority %s', (priority, p) => {
    expect(pts({ priority }, /priority$/)).toBe(p);
  });
  it('LOW priority adds nothing and is not listed', () => {
    expect(run({ priority: 'LOW' }).factors.some((f) => /priority/.test(f.label))).toBe(false);
  });

  it.each([['REFERRAL', 10], ['WEBSITE', 6], ['SOCIAL_MEDIA', 4], ['OTHER', 2]] as const)('source %s', (source, p) => {
    expect(pts({ source }, /source$/)).toBe(p);
  });

  it('activities in the last 14 days: 4 each, max 16, singular/plural', () => {
    expect(run({ activitiesLast14Days: 1 }).factors.map((f) => f.label)).toContain('1 activity in the last 14 days');
    expect(pts({ activitiesLast14Days: 1 }, /activit/)).toBe(4);
    expect(pts({ activitiesLast14Days: 3 }, '3 activities in the last 14 days')).toBe(12);
    expect(pts({ activitiesLast14Days: 9 }, '9 activities in the last 14 days')).toBe(16);
  });

  it('open deal: +10, +15 from 25,000', () => {
    expect(pts({ openDealCount: 1, openDealValue: 24_999 }, /^Open deal/)).toBe(10);
    expect(pts({ openDealCount: 1, openDealValue: 54_000 }, 'Open deal worth $54,000')).toBe(15);
    expect(pts({ openDealCount: 2, openDealValue: 25_000 }, '2 open deals worth $25,000')).toBe(15);
  });

  it('overdue tasks: -5 each, max -15', () => {
    expect(pts({ overdueTaskCount: 1 }, '1 overdue task')).toBe(-5);
    expect(pts({ overdueTaskCount: 2 }, '2 overdue tasks')).toBe(-10);
    expect(pts({ overdueTaskCount: 6 }, '6 overdue tasks')).toBe(-15);
  });

  it('inactivity: -10 only when older than 30 days and nothing in 30 days', () => {
    const old = new Date(NOW.getTime() - 31 * DAY);
    expect(pts({ createdAt: old }, 'No activity for 30+ days')).toBe(-10);
    expect(pts({ createdAt: old, hasActivityLast30Days: true }, 'No activity for 30+ days')).toBeUndefined();
    expect(pts({}, 'No activity for 30+ days')).toBeUndefined();
  });

  it('clamps at 0 and never exceeds 100', () => {
    const low = run({ status: 'NEW', createdAt: new Date(NOW.getTime() - 90 * DAY), overdueTaskCount: 5 });
    expect(low.factors.reduce((s, f) => s + f.points, 0)).toBeLessThan(12);
    const veryLow = run({ status: 'NEW', priority: 'LOW', source: 'OTHER', createdAt: new Date(NOW.getTime() - 90 * DAY), overdueTaskCount: 9 });
    expect(veryLow.score).toBe(0);
    const high = run({ status: 'CONVERTED', priority: 'HIGH', source: 'REFERRAL', activitiesLast14Days: 8, hasActivityLast30Days: true, openDealCount: 1, openDealValue: 90_000 });
    // With the current weights the best possible lead is 91, so the upper clamp is only a safety net
    expect(high.score).toBe(91);
    expect(high.score).toBeLessThanOrEqual(100);
  });

  it('score equals the sum of the factors when not clamped', () => {
    const r = run({ status: 'QUALIFIED', priority: 'HIGH', source: 'REFERRAL', activitiesLast14Days: 3, hasActivityLast30Days: true, openDealCount: 1, openDealValue: 54_000, overdueTaskCount: 2 });
    expect(r.score).toBe(30 + 15 + 10 + 12 + 15 - 10);
    expect(r.band).toBe('HOT');
  });

  it('LOST scores 0 with one factor, whatever else is true', () => {
    const r = run({ status: 'LOST', priority: 'HIGH', activitiesLast14Days: 5, openDealCount: 1, openDealValue: 99_000 });
    expect(r).toEqual({ score: 0, band: 'COLD', factors: [{ label: 'Lead is lost', points: 0 }] });
  });

  it('bands: HOT >= 70, WARM >= 40, else COLD', () => {
    expect(scoreBand(70)).toBe('HOT');
    expect(scoreBand(69)).toBe('WARM');
    expect(scoreBand(40)).toBe('WARM');
    expect(scoreBand(39)).toBe('COLD');
    expect(scoreBand(0)).toBe('COLD');
  });
});
