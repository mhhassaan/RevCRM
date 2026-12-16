/**
 * Workspace time zone helpers (no dependency, just Intl).
 *
 * Timestamps are stored in UTC. Everything that decides "which day" (dashboard ranges, trend buckets,
 * "due today", dates in CSV exports) uses ONE workspace zone from APP_TIMEZONE (an IANA name such as
 * Asia/Karachi, default UTC). A "local day" is a YYYY-MM-DD string; calendar arithmetic on those strings
 * is done in UTC (a calendar date has no zone), only the conversion to/from instants uses the zone.
 */

const DAY_MS = 86_400_000;
const DEFAULT_TIME_ZONE = 'UTC';

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    formatters.set(timeZone, f);
  }
  return f;
}

/** True when Intl knows the zone. */
export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat(undefined, { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** The configured workspace zone. Read on every call (like the throttle limits), so tests can switch it. */
export function getAppTimeZone(): string {
  return process.env.APP_TIMEZONE?.trim() || DEFAULT_TIME_ZONE;
}

/** Fail fast at startup with a clear message when APP_TIMEZONE is not a valid IANA zone. */
export function assertValidAppTimeZone(): void {
  const tz = getAppTimeZone();
  if (!isValidTimeZone(tz)) {
    throw new Error(`Invalid APP_TIMEZONE "${tz}": use an IANA time zone name such as "UTC" or "Asia/Karachi".`);
  }
}

/** The wall-clock time in `timeZone` at `instant`, expressed as if it were UTC (ms). */
function wallClockMs(instant: number, timeZone: string): number {
  const p: Record<string, number> = {};
  for (const part of formatter(timeZone).formatToParts(new Date(instant))) {
    if (part.type !== 'literal') p[part.type] = Number(part.value);
  }
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

/** Offset of the zone from UTC at `instant`, in ms (Karachi: +5h). */
function offsetMs(instant: number, timeZone: string): number {
  const t = Math.floor(instant / 1000) * 1000;
  return wallClockMs(t, timeZone) - t;
}

/** 'YYYY-MM-DD' calendar date of `instant` in `timeZone`. */
export function zonedDate(instant: Date, timeZone: string = getAppTimeZone()): string {
  return new Date(wallClockMs(instant.getTime(), timeZone)).toISOString().slice(0, 10);
}

/** Today's local date in `timeZone`. */
export const todayIn = (timeZone: string = getAppTimeZone(), now = new Date()): string => zonedDate(now, timeZone);

/** Add whole days to a 'YYYY-MM-DD' calendar date. */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * The UTC instant of local midnight at the start of `day` in `timeZone`. The offset is not constant
 * (DST), so: guess with the offset at the wall-clock time read as UTC, then re-check with the offset at
 * the guess. If midnight does not exist (a DST gap at 00:00), this lands on the first valid instant.
 */
export function zonedDayStartUtc(day: string, timeZone: string = getAppTimeZone()): Date {
  const wall = Date.parse(`${day}T00:00:00.000Z`);
  let guess = wall - offsetMs(wall, timeZone);
  const corrected = wall - offsetMs(guess, timeZone);
  if (corrected !== guess) guess = corrected;
  return new Date(guess);
}
