import { BadRequestException } from '@nestjs/common';

const DAY_MS = 86_400_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** A resolved reporting window. `start` is inclusive, `endExclusive` is the first instant AFTER the range. */
export interface DateRange {
  from: string; // YYYY-MM-DD (echoed back to the client)
  to: string; // YYYY-MM-DD, inclusive
  start: Date; // from 00:00:00.000 UTC
  endExclusive: Date; // (to + 1 day) 00:00:00.000 UTC, so the whole `to` day is included
}

/** Parse "YYYY-MM-DD" strictly (rejects 2025-02-31, "yesterday", "2025-1-5"...). Dates are treated as UTC. */
function parseDay(value: string, field: string): Date {
  const d = new Date(`${value}T00:00:00.000Z`);
  if (!DATE_RE.test(value) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) {
    throw new BadRequestException(`${field} must be a valid date in YYYY-MM-DD format`);
  }
  return d;
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Turn the optional ?from & ?to query values into a DateRange.
 *  - both missing: the last 30 days, ending today (today + the 29 days before it)
 *  - only `to`: 30 days ending at `to`; only `from`: from `from` until today (a future `from` is a 400)
 *  - `to` is inclusive through the end of that day (UTC)
 *  - from > to is a 400
 * `now` is injectable so the unit tests are deterministic.
 */
export function resolveDateRange(from?: string, to?: string, now = new Date()): DateRange {
  const today = parseDay(isoDay(now), 'today');
  const toDay = to ? parseDay(to, 'to') : today;
  const fromDay = from ? parseDay(from, 'from') : new Date(toDay.getTime() - 29 * DAY_MS);
  if (fromDay > toDay) throw new BadRequestException('from must be on or before to');
  return {
    from: isoDay(fromDay),
    to: isoDay(toDay),
    start: fromDay,
    endExclusive: new Date(toDay.getTime() + DAY_MS),
  };
}
