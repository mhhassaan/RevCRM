import { BadRequestException } from '@nestjs/common';
import { addDays, getAppTimeZone, todayIn, zonedDayStartUtc } from '../common/utils/timezone';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** A resolved reporting window. `start` is inclusive, `endExclusive` is the first instant AFTER the range. */
export interface DateRange {
  from: string; // YYYY-MM-DD, a local day in the workspace time zone (echoed back to the client)
  to: string; // YYYY-MM-DD, inclusive
  start: Date; // local midnight at the start of `from` (a UTC instant)
  endExclusive: Date; // local midnight after `to`, so the whole `to` day is included
}

/** Validate "YYYY-MM-DD" strictly (rejects 2025-02-31, "yesterday", "2025-1-5"...). Returns the same string. */
function parseDay(value: string, field: string): string {
  const d = new Date(`${value}T00:00:00.000Z`);
  if (!DATE_RE.test(value) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) {
    throw new BadRequestException(`${field} must be a valid date in YYYY-MM-DD format`);
  }
  return value;
}

/**
 * Turn the optional ?from & ?to query values into a DateRange. Days are LOCAL days of the workspace
 * time zone (APP_TIMEZONE, default UTC): the range starts at local midnight of `from` and ends at local
 * midnight after `to`.
 *  - both missing: the last 30 days, ending today (today + the 29 days before it)
 *  - only `to`: 30 days ending at `to`; only `from`: from `from` until today (a future `from` is a 400)
 *  - `to` is inclusive through the end of that local day
 *  - from > to is a 400
 * `now` and `timeZone` are injectable so the unit tests are deterministic.
 */
export function resolveDateRange(from?: string, to?: string, now = new Date(), timeZone = getAppTimeZone()): DateRange {
  const toDay = to ? parseDay(to, 'to') : todayIn(timeZone, now);
  const fromDay = from ? parseDay(from, 'from') : addDays(toDay, -29);
  if (fromDay > toDay) throw new BadRequestException('from must be on or before to');
  return {
    from: fromDay,
    to: toDay,
    start: zonedDayStartUtc(fromDay, timeZone),
    endExclusive: zonedDayStartUtc(addDays(toDay, 1), timeZone),
  };
}
