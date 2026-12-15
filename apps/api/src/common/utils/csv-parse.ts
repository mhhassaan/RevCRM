/**
 * Minimal RFC 4180 CSV parser (the counterpart of csv.ts). Pure, no dependencies.
 *
 * Handles quoted fields, escaped quotes (""), commas and line breaks inside quotes, CRLF / LF / CR
 * line endings, a UTF-8 byte order mark and a trailing line break. It does NOT guess the delimiter
 * (comma only) and does not decode anything: the caller passes text.
 *
 * Each returned row is one CSV record, so a quoted cell with a line break is still one row. That is
 * also how spreadsheets number rows, which keeps error messages ("row 7") in line with what the
 * user sees in Excel.
 */

export class CsvSyntaxError extends Error {
  /** 1-based record number where the problem starts (header = 1). */
  constructor(message: string, public row: number) {
    super(message);
  }
}

export function parseCsv(input: string): string[][] {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  let quoteRow = 1;
  // true once the current record has any content (so "" at EOF does not become a phantom row)
  let touched = false;
  // true right after a closing quote: only a comma or a line break may follow
  let closed = false;

  const endCell = () => {
    row.push(cell);
    cell = '';
    closed = false;
  };
  const endRow = () => {
    endCell();
    rows.push(row);
    row = [];
    touched = false;
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
          closed = true;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (closed && ch !== ',' && ch !== '\n' && ch !== '\r') {
      throw new CsvSyntaxError('Unexpected text after a closing quote.', rows.length + 1);
    }
    if (ch === '"') {
      if (cell !== '') {
        throw new CsvSyntaxError('A quote appears in the middle of a value. Wrap the whole value in quotes and double any inner quotes ("").', rows.length + 1);
      }
      inQuotes = true;
      quoteRow = rows.length + 1;
      touched = true;
    } else if (ch === ',') {
      endCell();
      touched = true;
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      endRow();
    } else {
      cell += ch;
      touched = true;
    }
  }
  if (inQuotes) throw new CsvSyntaxError('A quoted value is never closed (missing closing quote).', quoteRow);
  if (touched || cell !== '') endRow();
  return rows;
}
