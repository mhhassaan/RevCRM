import {
  addDays, assertValidAppTimeZone, getAppTimeZone, getTimeZoneSource, isValidTimeZone, parseTimeZoneHeader,
  todayIn, withRequestTimeZone, zonedDate, zonedDayStartUtc,
} from './timezone';

const iso = (d: Date) => d.toISOString();

describe('zonedDayStartUtc', () => {
  it('UTC: local midnight is UTC midnight', () => {
    expect(iso(zonedDayStartUtc('2026-03-05', 'UTC'))).toBe('2026-03-05T00:00:00.000Z');
  });

  it('Asia/Karachi (+5, no DST): midnight is 19:00Z the day before', () => {
    expect(iso(zonedDayStartUtc('2026-03-05', 'Asia/Karachi'))).toBe('2026-03-04T19:00:00.000Z');
    expect(iso(zonedDayStartUtc('2026-07-01', 'Asia/Karachi'))).toBe('2026-06-30T19:00:00.000Z');
  });

  it('Asia/Kolkata (+5:30)', () => {
    expect(iso(zonedDayStartUtc('2026-03-05', 'Asia/Kolkata'))).toBe('2026-03-04T18:30:00.000Z');
  });

  it('Pacific/Kiritimati (+14): midnight is 10:00Z the day before', () => {
    expect(iso(zonedDayStartUtc('2026-03-05', 'Pacific/Kiritimati'))).toBe('2026-03-04T10:00:00.000Z');
  });

  it('America/New_York across the spring-forward day (2026-03-08)', () => {
    expect(iso(zonedDayStartUtc('2026-03-07', 'America/New_York'))).toBe('2026-03-07T05:00:00.000Z'); // EST
    expect(iso(zonedDayStartUtc('2026-03-08', 'America/New_York'))).toBe('2026-03-08T05:00:00.000Z'); // still EST at 00:00
    expect(iso(zonedDayStartUtc('2026-03-09', 'America/New_York'))).toBe('2026-03-09T04:00:00.000Z'); // EDT
    // the spring-forward day is only 23 hours long
    const len = zonedDayStartUtc('2026-03-09', 'America/New_York').getTime() - zonedDayStartUtc('2026-03-08', 'America/New_York').getTime();
    expect(len).toBe(23 * 3_600_000);
  });

  it('America/New_York across the fall-back day (2026-11-01)', () => {
    expect(iso(zonedDayStartUtc('2026-11-01', 'America/New_York'))).toBe('2026-11-01T04:00:00.000Z'); // EDT
    expect(iso(zonedDayStartUtc('2026-11-02', 'America/New_York'))).toBe('2026-11-02T05:00:00.000Z'); // EST
    const len = zonedDayStartUtc('2026-11-02', 'America/New_York').getTime() - zonedDayStartUtc('2026-11-01', 'America/New_York').getTime();
    expect(len).toBe(25 * 3_600_000);
  });

  it('negative offset zone (Pacific/Honolulu, -10)', () => {
    expect(iso(zonedDayStartUtc('2026-03-05', 'Pacific/Honolulu'))).toBe('2026-03-05T10:00:00.000Z');
  });
});

describe('zonedDate', () => {
  it('21:30Z on 4 March is already 5 March in Karachi', () => {
    expect(zonedDate(new Date('2026-03-04T21:30:00.000Z'), 'Asia/Karachi')).toBe('2026-03-05');
    expect(zonedDate(new Date('2026-03-04T21:30:00.000Z'), 'UTC')).toBe('2026-03-04');
  });

  it('boundaries are exact (Karachi midnight = 19:00Z)', () => {
    expect(zonedDate(new Date('2026-03-04T18:59:59.999Z'), 'Asia/Karachi')).toBe('2026-03-04');
    expect(zonedDate(new Date('2026-03-04T19:00:00.000Z'), 'Asia/Karachi')).toBe('2026-03-05');
  });

  it('works for +5:30, +14 and a negative zone', () => {
    expect(zonedDate(new Date('2026-03-04T18:30:00.000Z'), 'Asia/Kolkata')).toBe('2026-03-05');
    expect(zonedDate(new Date('2026-03-04T10:00:00.000Z'), 'Pacific/Kiritimati')).toBe('2026-03-05');
    expect(zonedDate(new Date('2026-03-05T03:00:00.000Z'), 'America/New_York')).toBe('2026-03-04');
  });

  it('round-trips with zonedDayStartUtc', () => {
    for (const tz of ['UTC', 'Asia/Karachi', 'Asia/Kolkata', 'Pacific/Kiritimati', 'America/New_York']) {
      for (const day of ['2026-03-08', '2026-03-09', '2026-11-01', '2026-12-31']) {
        const start = zonedDayStartUtc(day, tz);
        expect(zonedDate(start, tz)).toBe(day);
        expect(zonedDate(new Date(start.getTime() - 1), tz)).toBe(addDays(day, -1));
      }
    }
  });
});

describe('todayIn / addDays', () => {
  it('todayIn uses the zone', () => {
    const now = new Date('2026-03-04T21:30:00.000Z');
    expect(todayIn('Asia/Karachi', now)).toBe('2026-03-05');
    expect(todayIn('UTC', now)).toBe('2026-03-04');
  });

  it('addDays crosses month and year ends', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
  });
});

describe('APP_TIMEZONE', () => {
  const saved = process.env.APP_TIMEZONE;
  afterEach(() => {
    if (saved === undefined) delete process.env.APP_TIMEZONE;
    else process.env.APP_TIMEZONE = saved;
  });

  it('defaults to UTC', () => {
    delete process.env.APP_TIMEZONE;
    expect(getAppTimeZone()).toBe('UTC');
    expect(() => assertValidAppTimeZone()).not.toThrow();
  });

  it('accepts an IANA name and rejects nonsense with a clear message', () => {
    process.env.APP_TIMEZONE = 'Asia/Karachi';
    expect(() => assertValidAppTimeZone()).not.toThrow();
    process.env.APP_TIMEZONE = 'Mars/Olympus';
    expect(() => assertValidAppTimeZone()).toThrow(/Invalid APP_TIMEZONE "Mars\/Olympus"/);
    expect(isValidTimeZone('Not A Zone')).toBe(false);
  });
});

describe('effective zone: APP_TIMEZONE, else the browser header, else UTC', () => {
  const saved = process.env.APP_TIMEZONE;
  afterEach(() => {
    if (saved === undefined) delete process.env.APP_TIMEZONE;
    else process.env.APP_TIMEZONE = saved;
  });

  it('uses the browser zone when APP_TIMEZONE is not set', () => {
    delete process.env.APP_TIMEZONE;
    withRequestTimeZone('Asia/Dubai', () => {
      expect(getAppTimeZone()).toBe('Asia/Dubai');
      expect(getTimeZoneSource()).toBe('browser');
    });
  });

  it('APP_TIMEZONE wins over the browser zone', () => {
    process.env.APP_TIMEZONE = 'Asia/Karachi';
    withRequestTimeZone('Asia/Dubai', () => {
      expect(getAppTimeZone()).toBe('Asia/Karachi');
      expect(getTimeZoneSource()).toBe('workspace');
    });
  });

  it('falls back to UTC with neither (Swagger, curl)', () => {
    delete process.env.APP_TIMEZONE;
    withRequestTimeZone(undefined, () => {
      expect(getAppTimeZone()).toBe('UTC');
      expect(getTimeZoneSource()).toBe('default');
    });
  });

  it('accepts only short, valid IANA names from the header', () => {
    expect(parseTimeZoneHeader(' Asia/Karachi ')).toBe('Asia/Karachi');
    expect(parseTimeZoneHeader('Mars/Olympus')).toBeUndefined();
    expect(parseTimeZoneHeader('')).toBeUndefined();
    expect(parseTimeZoneHeader(['Asia/Karachi'])).toBeUndefined();
    expect(parseTimeZoneHeader(`Asia/${'x'.repeat(80)}`)).toBeUndefined();
  });
});
