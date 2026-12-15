import { BadRequestException } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { plainToInstance } from 'class-transformer';
import { IsBoolean, IsString, validateSync } from 'class-validator';
import { CsvSyntaxError, parseCsv } from './csv-parse';

/** Limits per import request. The JSON body limit for the import routes (setup.ts) leaves room for 1 MB of text. */
export const IMPORT_MAX_ROWS = 1000;
export const IMPORT_MAX_CHARS = 1_000_000;
export const IMPORT_PREVIEW_ROWS = 5;

export class ImportCsvDto {
  @ApiProperty({ description: 'The whole file as text (UTF-8). Max 1 MB and 1,000 data rows.' })
  @IsString()
  csv!: string;

  @ApiProperty({ description: 'true: only validate and report. false: import, all or nothing.' })
  @IsBoolean()
  dryRun!: boolean;
}

export interface ImportIssue {
  /** Spreadsheet row number: the header is row 1, the first data row is row 2. */
  row: number;
  column?: string;
  message: string;
}

export interface ImportReport {
  /** Non-empty data rows in the file. */
  total: number;
  /** Rows without any error. */
  valid: number;
  errors: ImportIssue[];
  warnings: ImportIssue[];
  /** Column names of `preview`, in order. */
  columns: string[];
  /** First rows as they would be saved (labels, resolved owner/company), also when they have errors. */
  preview: { row: number; values: Record<string, string> }[];
}

export interface ImportColumn {
  key: string;
  /** Header as the export writes it. */
  header: string;
  aliases?: string[];
  required?: boolean;
  /** Written by the export but meaningless on import (e.g. Created). Accepted silently. */
  ignored?: boolean;
}

export interface ImportRecord {
  row: number;
  cells: Record<string, string>;
}

/** What a service returns for each data row. */
export interface RowResult<T> {
  row: number;
  values: Record<string, string>;
  data?: T;
  errors: { column?: string; message: string }[];
}

// ---------- cells and headers ----------

/** Lower-case, trimmed, "_" "-" and runs of spaces collapsed: "First_Name" and "first  name" match. */
export const normalizeLabel = (s: string) => s.replace(/^﻿/, '').trim().toLowerCase().replace(/[\s_-]+/g, ' ');

/** Case-insensitive name key (whitespace collapsed, punctuation kept): "Acme-Corp" and "Acme Corp" stay different. */
export const foldName = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Trim a cell and undo the export's formula protection: the export writes `'=1+1` for the text
 * `=1+1`, so a leading quote followed by = + - @ is removed. Empty cells become ''.
 */
export function cleanCell(raw: string): string {
  const t = raw.trim();
  return /^'[=+\-@]/.test(t) ? t.slice(1) : t;
}

/** Match a cell against enum codes and labels ("Social media" / SOCIAL_MEDIA / social-media). */
export function matchEnum<K extends string>(value: string, labels: Record<K, string>): K | undefined {
  const v = normalizeLabel(value);
  return (Object.keys(labels) as K[]).find((code) => normalizeLabel(code) === v || normalizeLabel(labels[code]) === v);
}

/** "Website, Referral, Social media" for error messages. */
export const listLabels = (labels: Record<string, string>) => Object.values(labels).join(', ');

// ---------- DTO validation (same rules as the forms) ----------

/**
 * Run the create DTO on a plain object. Returns the transformed DTO and one issue per failed
 * rule, attributed to the CSV column of the property (`columnOf`).
 */
export function validateWithDto<T extends object>(
  cls: new () => T,
  plain: Record<string, unknown>,
  columnOf: Record<string, string>,
): { dto: T; errors: { column?: string; message: string }[] } {
  const dto = plainToInstance(cls, plain);
  const errors = validateSync(dto, { whitelist: false }).flatMap((e) => {
    const column = columnOf[e.property];
    const first = Object.values(e.constraints ?? {})[0] ?? 'is not valid';
    // "email must be an email" -> "Email must be an email"
    const message = column && first.startsWith(e.property) ? column + first.slice(e.property.length) : first;
    return [{ column, message: message.charAt(0).toUpperCase() + message.slice(1) }];
  });
  return { dto, errors };
}

// ---------- reading the file ----------

export interface ParsedFile {
  records: ImportRecord[];
  /** Rows that could not even be split into columns. */
  rowErrors: ImportIssue[];
  fileErrors: ImportIssue[];
  warnings: ImportIssue[];
  total: number;
}

export function readImportFile(text: string, columns: ImportColumn[]): ParsedFile {
  const out: ParsedFile = { records: [], rowErrors: [], fileErrors: [], warnings: [], total: 0 };
  if (text.length > IMPORT_MAX_CHARS) {
    throw new BadRequestException('The file is larger than 1 MB. Split it into smaller files.');
  }
  let rows: string[][];
  try {
    rows = parseCsv(text);
  } catch (e) {
    if (!(e instanceof CsvSyntaxError)) throw e;
    out.fileErrors.push({ row: e.row, message: `The file is not valid CSV: ${e.message}` });
    return out;
  }
  if (rows.length === 0 || (rows.length === 1 && rows[0].every((c) => c.trim() === ''))) {
    out.fileErrors.push({ row: 1, message: 'The file is empty. The first row must contain the column names.' });
    return out;
  }

  // Header: key -> cell index (first match wins)
  const header = rows[0];
  const byName = new Map<string, ImportColumn>();
  for (const c of columns) for (const n of [c.header, ...(c.aliases ?? [])]) byName.set(normalizeLabel(n), c);
  const indexOf = new Map<string, number>();
  header.forEach((h, i) => {
    const name = h.replace(/^﻿/, '').trim();
    if (name === '') return;
    const col = byName.get(normalizeLabel(name));
    if (!col) {
      out.warnings.push({ row: 1, column: name, message: `Column "${name}" is not recognised and will be ignored.` });
    } else if (indexOf.has(col.key)) {
      out.warnings.push({ row: 1, column: name, message: `Column "${name}" appears more than once; only the first one is used.` });
    } else if (!col.ignored) {
      indexOf.set(col.key, i);
    }
  });
  for (const c of columns) {
    if (c.required && !indexOf.has(c.key)) {
      out.fileErrors.push({ row: 1, column: c.header, message: `The required column "${c.header}" is missing.` });
    }
  }

  const dataRows = rows.slice(1);
  const nonBlank = dataRows.filter((r) => r.some((c) => c.trim() !== '')).length;
  if (nonBlank > IMPORT_MAX_ROWS) {
    throw new BadRequestException(`The file has ${nonBlank.toLocaleString('en-US')} rows. The limit is ${IMPORT_MAX_ROWS.toLocaleString('en-US')} rows per import; split the file.`);
  }
  if (nonBlank === 0 && out.fileErrors.length === 0) {
    out.fileErrors.push({ row: 1, message: 'The file has a header but no data rows.' });
  }
  out.total = nonBlank;
  if (out.fileErrors.length) return out;

  dataRows.forEach((r, i) => {
    const row = i + 2;
    if (r.every((c) => c.trim() === '')) return; // blank line: ignored, numbering stays aligned with the sheet
    if (r.length !== header.length) {
      out.rowErrors.push({ row, message: `Row has ${r.length} ${r.length === 1 ? 'value' : 'values'} but the header has ${header.length} columns. Check for a missing or extra comma or an unclosed quote.` });
      return;
    }
    const cells: Record<string, string> = {};
    for (const [key, idx] of indexOf) cells[key] = cleanCell(r[idx]);
    out.records.push({ row, cells });
  });
  return out;
}

// ---------- the whole flow ----------

export interface ImportRun<T> {
  dto: ImportCsvDto;
  columns: ImportColumn[];
  /** Display columns of the preview, in order. */
  previewColumns: string[];
  /** Validate every record (and cross-check the file). Extra warnings may be added to `warnings`. */
  rows: (records: ImportRecord[], warnings: ImportIssue[]) => Promise<RowResult<T>[]>;
  /** Write all valid rows in ONE transaction. Only called when there are no errors. */
  commit: (data: T[]) => Promise<void>;
  noun: string;
}

export type ImportOutcome = ImportReport & { imported: number };

export async function runCsvImport<T>(run: ImportRun<T>): Promise<ImportOutcome> {
  const file = readImportFile(run.dto.csv, run.columns);
  const warnings = [...file.warnings];
  const results = file.fileErrors.length ? [] : await run.rows(file.records, warnings);

  const errors: ImportIssue[] = [...file.fileErrors, ...file.rowErrors];
  for (const r of results) for (const e of r.errors) errors.push({ row: r.row, column: e.column, message: e.message });
  errors.sort((a, b) => a.row - b.row);
  warnings.sort((a, b) => a.row - b.row);

  const failedRows = new Set(errors.map((e) => e.row));
  const valid = results.filter((r) => !failedRows.has(r.row)).length;
  const preview = results.slice(0, IMPORT_PREVIEW_ROWS).map((r) => ({ row: r.row, values: r.values }));
  const report: ImportReport = { total: file.total, valid, errors, warnings, columns: run.previewColumns, preview };

  if (run.dto.dryRun) return { ...report, imported: 0 };
  if (errors.length) {
    const n = failedRows.size;
    throw new BadRequestException({
      message: file.fileErrors.length
        ? `Nothing was imported: ${file.fileErrors[0].message}`
        : `Nothing was imported: ${n} ${n === 1 ? 'row has' : 'rows have'} problems. Fix the file and try again.`,
      report,
    });
  }
  await run.commit(results.map((r) => r.data as T));
  return { ...report, imported: results.length };
}
