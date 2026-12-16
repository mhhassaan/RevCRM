import { registerDecorator, ValidationArguments, ValidationOptions } from 'class-validator';

/** Earliest and latest year the CRM accepts in any date input. */
export const MIN_CRM_YEAR = 1900;
export const MAX_CRM_YEAR = 2100;

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;

/** True when year-month-day is a real calendar day (rejects 2026-02-30) inside the allowed years. */
export function isRealCalendarDay(year: number, month: number, day: number): boolean {
  if (year < MIN_CRM_YEAR || year > MAX_CRM_YEAR) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

/**
 * Strict date parser for every date the API accepts. Allowed forms only:
 *   YYYY-MM-DD                                  (a calendar day, read as UTC midnight)
 *   YYYY-MM-DDTHH:mm[:ss[.sss]](Z|+HH:mm|-HH:mm) (a full ISO date-time with an offset)
 * Anything else (week dates, ordinal dates, 20261231, a date-time without an offset) returns null,
 * as does a day that does not exist or a year outside 1900-2100. `dateOnly` refuses the date-time form.
 */
export function parseCrmDate(value: unknown, opts: { dateOnly?: boolean } = {}): Date | null {
  if (typeof value !== 'string') return null;
  const dayMatch = DATE_ONLY.exec(value);
  if (dayMatch) {
    const [y, m, d] = [Number(dayMatch[1]), Number(dayMatch[2]), Number(dayMatch[3])];
    return isRealCalendarDay(y, m, d) ? new Date(`${value}T00:00:00.000Z`) : null;
  }
  if (opts.dateOnly) return null;
  const m = DATE_TIME.exec(value);
  if (!m) return null;
  const [y, mo, d, h, mi] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5])];
  const s = m[6] === undefined ? 0 : Number(m[6]);
  if (!isRealCalendarDay(y, mo, d) || h > 23 || mi > 59 || s > 59) return null;
  if (m[7] !== 'Z') {
    const [oh, om] = m[7].slice(1).split(':').map(Number);
    if (oh > 23 || om > 59) return null;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  const year = parsed.getUTCFullYear();
  return year >= MIN_CRM_YEAR && year <= MAX_CRM_YEAR ? parsed : null;
}

/** class-validator decorator around parseCrmDate. Use it on every date input instead of @IsDateString. */
export function IsCrmDate(opts: { dateOnly?: boolean } = {}, validationOptions?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isCrmDate',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate: (value: unknown) => parseCrmDate(value, opts) !== null,
        defaultMessage: (args?: ValidationArguments) =>
          opts.dateOnly
            ? `${args?.property} must be a valid date in YYYY-MM-DD format (years ${MIN_CRM_YEAR} to ${MAX_CRM_YEAR})`
            : `${args?.property} must be a valid date (YYYY-MM-DD) or date-time (YYYY-MM-DDTHH:mm:ssZ), years ${MIN_CRM_YEAR} to ${MAX_CRM_YEAR}`,
      },
    });
}
