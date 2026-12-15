import { BadRequestException } from '@nestjs/common';
import { CreateLeadDto } from '../../leads/dto/create-lead.dto';
import { cleanCell, ImportColumn, matchEnum, readImportFile, validateWithDto, IMPORT_MAX_ROWS } from './csv-import';
import { SOURCE_LABEL, STATUS_LABEL } from './labels';

const COLS: ImportColumn[] = [
  { key: 'name', header: 'Name', required: true, aliases: ['Full name'] },
  { key: 'email', header: 'Email', aliases: ['E-mail'] },
  { key: 'created', header: 'Created', ignored: true },
];

describe('cleanCell', () => {
  it('trims and removes the export formula protection quote', () => {
    expect(cleanCell('  Jane  ')).toBe('Jane');
    expect(cleanCell("'+1555")).toBe('+1555');
    expect(cleanCell("'=1+1")).toBe('=1+1');
    expect(cleanCell("'-5")).toBe('-5');
    expect(cleanCell("'@home")).toBe('@home');
  });
  it('keeps other leading quotes', () => {
    expect(cleanCell("'Twas")).toBe("'Twas");
    expect(cleanCell("O'Brien")).toBe("O'Brien");
  });
});

describe('matchEnum', () => {
  it('accepts labels and codes, case-insensitively', () => {
    expect(matchEnum('Social media', SOURCE_LABEL)).toBe('SOCIAL_MEDIA');
    expect(matchEnum('SOCIAL_MEDIA', SOURCE_LABEL)).toBe('SOCIAL_MEDIA');
    expect(matchEnum('social-media', SOURCE_LABEL)).toBe('SOCIAL_MEDIA');
    expect(matchEnum(' qualified ', STATUS_LABEL)).toBe('QUALIFIED');
  });
  it('returns undefined for unknown values', () => {
    expect(matchEnum('Warm', STATUS_LABEL)).toBeUndefined();
  });
});

describe('validateWithDto', () => {
  it('reuses the DTO rules and names the CSV column', () => {
    const { errors } = validateWithDto(CreateLeadDto, { name: '', email: 'nope' }, { name: 'Name', email: 'Email' });
    expect(errors.map((e) => e.column).sort()).toEqual(['Email', 'Name']);
    expect(errors.find((e) => e.column === 'Email')?.message).toBe('Email must be an email');
  });
  it('applies the DTO transforms (trim, lower-case email)', () => {
    const { dto, errors } = validateWithDto(CreateLeadDto, { name: '  Jane ', email: ' JANE@X.COM ' }, {});
    expect(errors).toEqual([]);
    expect(dto.name).toBe('Jane');
    expect(dto.email).toBe('jane@x.com');
  });
});

describe('readImportFile', () => {
  it('maps headers case-insensitively with aliases and numbers rows like a spreadsheet', () => {
    const f = readImportFile('﻿FULL NAME , e-mail\r\nJane,j@x.com\r\n\r\nBob,b@x.com\r\n', COLS);
    expect(f.fileErrors).toEqual([]);
    expect(f.total).toBe(2);
    expect(f.records).toEqual([
      { row: 2, cells: { name: 'Jane', email: 'j@x.com' } },
      { row: 4, cells: { name: 'Bob', email: 'b@x.com' } },
    ]);
  });

  it('warns about unknown columns but not about export-only ones', () => {
    const f = readImportFile('Name,Created,Favourite colour\nJane,2026-01-01,red', COLS);
    expect(f.warnings).toHaveLength(1);
    expect(f.warnings[0]).toMatchObject({ row: 1, column: 'Favourite colour' });
    expect(f.records[0].cells).toEqual({ name: 'Jane' });
  });

  it('reports a missing required column as one file-level error', () => {
    const f = readImportFile('Email\nj@x.com\nb@x.com', COLS);
    expect(f.fileErrors).toHaveLength(1);
    expect(f.fileErrors[0]).toMatchObject({ row: 1, column: 'Name' });
  });

  it('reports rows with the wrong column count', () => {
    const f = readImportFile('Name,Email\nJane,j@x.com\nBob\nAnn,a@x.com,extra', COLS);
    expect(f.records).toHaveLength(1);
    expect(f.rowErrors.map((e) => e.row)).toEqual([3, 4]);
  });

  it('handles quoted multi-line cells as one row', () => {
    const f = readImportFile('Name,Email\n"Doe, Jane","j@x.com"\n"A\nB",b@x.com\nC,c@x.com', COLS);
    expect(f.records.map((r) => r.row)).toEqual([2, 3, 4]);
    expect(f.records[1].cells.name).toBe('A\nB');
  });

  it('reports syntax errors, empty files and header-only files', () => {
    expect(readImportFile('Name\n"oops', COLS).fileErrors[0].message).toMatch(/not valid CSV/);
    expect(readImportFile('', COLS).fileErrors[0].message).toMatch(/empty/);
    expect(readImportFile('Name,Email\n', COLS).fileErrors[0].message).toMatch(/no data rows/);
  });

  it('rejects too many rows and too much text with a 400', () => {
    const many = 'Name\n' + Array.from({ length: IMPORT_MAX_ROWS + 1 }, (_, i) => `n${i}`).join('\n');
    expect(() => readImportFile(many, COLS)).toThrow(BadRequestException);
    expect(() => readImportFile('Name\n' + 'x'.repeat(1_000_001), COLS)).toThrow(/1 MB/);
    expect(() => readImportFile('Name\n' + Array.from({ length: IMPORT_MAX_ROWS }, () => 'x').join('\n'), COLS)).not.toThrow();
  });
});
