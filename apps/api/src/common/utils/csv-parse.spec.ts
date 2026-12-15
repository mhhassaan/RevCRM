import { CsvSyntaxError, parseCsv } from './csv-parse';
import { toCsv } from './csv';

describe('parseCsv', () => {
  it('parses simple rows with LF, CRLF and CR endings', () => {
    const expected = [['a', 'b'], ['1', '2']];
    expect(parseCsv('a,b\n1,2')).toEqual(expected);
    expect(parseCsv('a,b\r\n1,2')).toEqual(expected);
    expect(parseCsv('a,b\r1,2')).toEqual(expected);
  });

  it('ignores a UTF-8 BOM and a trailing line break', () => {
    expect(parseCsv('﻿a,b\r\n1,2\r\n')).toEqual([['a', 'b'], ['1', '2']]);
    expect(parseCsv('a\n')).toEqual([['a']]);
  });

  it('returns no rows for empty input', () => {
    expect(parseCsv('')).toEqual([]);
    expect(parseCsv('﻿')).toEqual([]);
  });

  it('keeps empty cells, including a trailing one', () => {
    expect(parseCsv('a,,c\n,,\n1,2,')).toEqual([['a', '', 'c'], ['', '', ''], ['1', '2', '']]);
  });

  it('keeps blank lines in the middle as single empty cells (so row numbers stay right)', () => {
    expect(parseCsv('a\n\nb')).toEqual([['a'], [''], ['b']]);
  });

  it('handles quoted fields with commas, escaped quotes and line breaks', () => {
    const csv = 'name,note\r\n"Doe, Jane","said ""hi"""\r\n"multi\r\nline",x\r\n';
    expect(parseCsv(csv)).toEqual([
      ['name', 'note'],
      ['Doe, Jane', 'said "hi"'],
      ['multi\r\nline', 'x'],
    ]);
  });

  it('treats an empty quoted field as an empty cell', () => {
    expect(parseCsv('"",a\n""\n')).toEqual([['', 'a'], ['']]);
  });

  it('counts a multi-line quoted cell as one record', () => {
    expect(parseCsv('a\n"x\ny"\nz')).toHaveLength(3);
  });

  it('keeps whitespace and quotes inside unquoted-looking text', () => {
    expect(parseCsv(' a , b ')).toEqual([[' a ', ' b ']]);
  });

  it('throws for an unterminated quote and reports the row where it starts', () => {
    try {
      parseCsv('a,b\n1,"oops\n2,3');
      fail('should have thrown');
    } catch (e) {
      expect(e).toBeInstanceOf(CsvSyntaxError);
      expect((e as CsvSyntaxError).row).toBe(2);
    }
  });

  it('throws for a quote in the middle of a value and for text after a closing quote', () => {
    expect(() => parseCsv('ab"c,d')).toThrow(CsvSyntaxError);
    expect(() => parseCsv('"abc"d,e')).toThrow(CsvSyntaxError);
  });

  it('round-trips whatever toCsv writes', () => {
    const rows = [['Name', 'Notes'], ['Zoë "Z" Doe', 'line1\r\nline2, with comma'], ['', '=1+1']];
    const csv = toCsv(
      [{ header: 'Name', value: (r: string[]) => r[0] }, { header: 'Notes', value: (r: string[]) => r[1] }],
      rows.slice(1),
    );
    expect(parseCsv(csv)).toEqual([rows[0], ['Zoë "Z" Doe', 'line1\r\nline2, with comma'], ['', "'=1+1"]]);
  });
});
