import { CSV_BOM, escapeCsvCell, toCsv } from './csv';
import { capRows, EXPORT_MAX_ROWS, isoDate, money } from './csv-export';

describe('escapeCsvCell', () => {
  it('leaves plain text alone and writes null/undefined as empty', () => {
    expect(escapeCsvCell('Acme')).toBe('Acme');
    expect(escapeCsvCell(null)).toBe('');
    expect(escapeCsvCell(undefined)).toBe('');
  });

  it('quotes fields with comma, quote or line breaks and doubles inner quotes', () => {
    expect(escapeCsvCell('Doe, Jane')).toBe('"Doe, Jane"');
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvCell('line1\nline2')).toBe('"line1\nline2"');
    expect(escapeCsvCell('line1\r\nline2')).toBe('"line1\r\nline2"');
  });

  it.each(['=1+1', '+1', '-1', '@SUM(A1)', '\tx', '\rx'])('prefixes a quote to formula-like text %j', (text) => {
    const out = escapeCsvCell(text);
    expect(out.replace(/^"/, '').startsWith("'")).toBe(true);
  });

  it('prefixes then quotes when the formula text also needs quoting', () => {
    expect(escapeCsvCell('=HYPERLINK("http://x","y")')).toBe('"\'=HYPERLINK(""http://x"",""y"")"');
  });

  it('does not prefix text that merely contains those characters, or numbers', () => {
    expect(escapeCsvCell('a=b')).toBe('a=b');
    expect(escapeCsvCell('x-ray')).toBe('x-ray');
    expect(escapeCsvCell(42)).toBe('42');
    expect(escapeCsvCell(-5)).toBe('-5');
    expect(escapeCsvCell(12.5)).toBe('12.5');
    expect(escapeCsvCell(Number.NaN)).toBe('');
  });

  it('keeps numeric-looking money strings untouched', () => {
    expect(escapeCsvCell('1250.00')).toBe('1250.00');
  });
});

describe('toCsv', () => {
  const columns = [
    { header: 'Name', value: (r: { n: string; v: number }) => r.n },
    { header: 'Value, USD', value: (r: { n: string; v: number }) => r.v },
  ];

  it('starts with a UTF-8 BOM, uses CRLF and ends with a final CRLF', () => {
    const csv = toCsv(columns, [{ n: 'Zoë', v: 1 }, { n: 'Bob', v: 2 }]);
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    expect(csv).toBe('﻿Name,"Value, USD"\r\nZoë,1\r\nBob,2\r\n');
    expect(csv.replace(/\r\n/g, '').includes('\n')).toBe(false);
  });

  it('writes only the header for no rows', () => {
    expect(toCsv(columns, [])).toBe('﻿Name,"Value, USD"\r\n');
  });

  it('protects against formula injection in the data', () => {
    const csv = toCsv(columns, [{ n: '=cmd|\' /C calc\'!A0', v: 3 }]);
    expect(csv.split('\r\n')[1].startsWith("'=cmd")).toBe(true);
  });
});

describe('export helpers', () => {
  it('formats dates and money', () => {
    expect(isoDate(new Date('2026-03-05T23:59:00Z'))).toBe('2026-03-05');
    expect(isoDate(null)).toBe('');
    expect(money('1250')).toBe('1250.00');
    expect(money(0.5)).toBe('0.50');
  });

  it('caps rows and reports truncation', () => {
    const many = Array.from({ length: EXPORT_MAX_ROWS + 1 }, (_, i) => i);
    expect(capRows(many)).toEqual({ rows: many.slice(0, EXPORT_MAX_ROWS), truncated: true });
    expect(capRows(many.slice(0, EXPORT_MAX_ROWS)).truncated).toBe(false);
  });
});
