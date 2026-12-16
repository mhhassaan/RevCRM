import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Time zone helpers (no dependency, just Intl).
 *
 * Timestamps are stored in UTC and shown in the browser's zone. Everything that decides "which day"
 * (dashboard ranges, trend buckets, "due today", dates in CSV exports) uses the EFFECTIVE zone:
 *   1. APP_TIMEZONE when it is set (one workspace zone for everyone, so reports always agree),
 *   2. otherwise the zone the browser sent in the X-Time-Zone header (each user gets their own days),
 *   3. otherwise UTC (Swagger, curl, other non-browser clients).
 * A "local day" is a YYYY-MM-DD string; calendar arithmetic on those strings is done in UTC (a calendar
 * date has no zone), only the conversion to/from instants uses the zone.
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

/** Header the web app sends with every API call: the browser's IANA zone. */
export const TIME_ZONE_HEADER = 'x-time-zone';

/** The zone of the request being handled (from TIME_ZONE_HEADER), set by timeZoneMiddleware. */
const requestZone = new AsyncLocalStorage<{ timeZone?: string }>();

/** The fixed workspace zone from APP_TIMEZONE, or undefined when it is not set. Read on every call so tests can switch it. */
export function getWorkspaceTimeZone(): string | undefined {
  return process.env.APP_TIMEZONE?.trim() || undefined;
}

/** Where the effective zone comes from (returned by /auth/me so the UI can explain it). */
export type TimeZoneSource = 'workspace' | 'browser' | 'default';

export function getTimeZoneSource(): TimeZoneSource {
  if (getWorkspaceTimeZone()) return 'workspace';
  return requestZone.getStore()?.timeZone ? 'browser' : 'default';
}

/** The effective zone for "which day" decisions: APP_TIMEZONE, else the request's browser zone, else UTC. */
export function getAppTimeZone(): string {
  return getWorkspaceTimeZone() ?? requestZone.getStore()?.timeZone ?? DEFAULT_TIME_ZONE;
}

/** Accept a header value only when it is a short, valid IANA zone; anything else is ignored (falls back). */
export function parseTimeZoneHeader(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const tz = value.trim();
  return tz && tz.length <= 64 && isValidTimeZone(tz) ? tz : undefined;
}

/** Express middleware: run the rest of the request with the browser's zone available to getAppTimeZone(). */
export function timeZoneMiddleware(req: { headers: Record<string, unknown> }, _res: unknown, next: () => void): void {
  requestZone.run({ timeZone: parseTimeZoneHeader(req.headers[TIME_ZONE_HEADER]) }, next);
}

/** Run `fn` as if the request carried `timeZone` (used by unit tests). */
export function withRequestTimeZone<T>(timeZone: string | undefined, fn: () => T): T {
  return requestZone.run({ timeZone }, fn);
}

/** Fail fast at startup with a clear message when APP_TIMEZONE is set but not a valid IANA zone. */
export function assertValidAppTimeZone(): void {
  const tz = getWorkspaceTimeZone();
  if (tz && !isValidTimeZone(tz)) {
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
