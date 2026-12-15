/**
 * Minimal CSV serializer (RFC 4180) with spreadsheet-injection protection. Pure, no dependencies.
 */

export type CsvCell = string | number | null | undefined;

export interface CsvColumn<T> {
  /** Human-readable header, e.g. "Expected close". */
  header: string;
  value: (row: T) => CsvCell;
}

/** UTF-8 byte order mark: makes Excel open the file as UTF-8 (otherwise "Zoë" turns into "ZoÃ«"). */
export const CSV_BOM = '﻿';
/** RFC 4180 line ending. */
export const CSV_EOL = '\r\n';

/**
 * CSV / formula injection (OWASP "CSV Injection"): when a cell that starts with `=`, `+`, `-`, `@`,
 * a tab or a carriage return is opened in Excel / LibreOffice / Sheets it can be evaluated as a
 * formula (e.g. a lead named `=HYPERLINK("http://evil",...)`). User-controlled text ends up in
 * these files, so we neutralise it by prefixing a single quote (OWASP's recommendation), which
 * stops the cell being evaluated. Trade-off: the quote stays visible in the exported cell, e.g. a
 * phone number "+1555..." exports as "'+1555...". Only STRING cells are touched: numbers are
 * written as-is (values here are never negative, and a number is never a formula).
 */
const FORMULA_START = /^[=+\-@\t\r]/;

export function escapeCsvCell(cell: CsvCell): string {
  if (cell === null || cell === undefined) return '';
  let text: string;
  if (typeof cell === 'number') {
    text = Number.isFinite(cell) ? String(cell) : '';
    return text;
  }
  text = FORMULA_START.test(cell) ? `'${cell}` : cell;
  // RFC 4180: quote fields containing a comma, a double quote or a line break; double inner quotes
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Serialize rows to CSV text: BOM + header row + one line per row, lines joined by CRLF
 * (with a final CRLF). Headers are escaped like any other cell.
 */
export function toCsv<T>(columns: CsvColumn<T>[], rows: T[]): string {
  const lines = [
    columns.map((c) => escapeCsvCell(c.header)).join(','),
    ...rows.map((r) => columns.map((c) => escapeCsvCell(c.value(r))).join(',')),
  ];
  return CSV_BOM + lines.join(CSV_EOL) + CSV_EOL;
}
