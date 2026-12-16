import { Response } from 'express';
import { CsvCell } from './csv';
import { getAppTimeZone, zonedDate } from './timezone';

/** Hard cap per export. If more rows match, the first 5000 (in the list's sort order) are returned. */
export const EXPORT_MAX_ROWS = 5000;

/** Fetch one row more than the cap, so we can tell "exactly 5000" from "more than 5000". */
export const EXPORT_FETCH_ROWS = EXPORT_MAX_ROWS + 1;

/** Result of an export service call: the CSV text plus whether the row cap cut the data. */
export interface CsvExport {
  csv: string;
  truncated: boolean;
}

/** Keep at most the cap and report whether rows were dropped. */
export function capRows<T>(rows: T[]): { rows: T[]; truncated: boolean } {
  return rows.length > EXPORT_MAX_ROWS
    ? { rows: rows.slice(0, EXPORT_MAX_ROWS), truncated: true }
    : { rows, truncated: false };
}

/**
 * Calendar date of a timestamp in the workspace time zone (APP_TIMEZONE): "2026-03-05".
 * Pass 'UTC' for date-only values (e.g. a deal's expected close date), which are stored as UTC midnight.
 */
export const isoDate = (d: Date | null | undefined, timeZone: string = getAppTimeZone()): CsvCell =>
  d ? zonedDate(d, timeZone) : '';

/** Money as a plain number with two decimals ("1250.00"): no currency symbol, no thousands separator. */
export const money = (v: unknown): string => Number(v).toFixed(2);

/** Sets the download headers and returns the body. Use with `@Res({ passthrough: true })`. */
export function sendCsv(res: Response, entity: string, result: CsvExport, now = new Date()): string {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="revcrm-${entity}-${zonedDate(now)}.csv"`);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Export-Truncated', result.truncated ? 'true' : 'false');
  return result.csv;
}

/** Swagger description shared by all export endpoints. */
export const EXPORT_DESCRIPTION =
  `Same filters, sort and ownership rules as the list (without paging). Returns at most ${EXPORT_MAX_ROWS} rows; ` +
  'when more rows match, the first rows are returned and the header `X-Export-Truncated: true` is set. ' +
  'UTF-8 with BOM, CRLF line endings, text cells that start with = + - @ are prefixed with a quote (formula-injection protection).';
