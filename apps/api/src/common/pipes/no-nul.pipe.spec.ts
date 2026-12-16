import { BadRequestException } from '@nestjs/common';
import { containsNul, NoNulPipe } from './no-nul.pipe';

describe('NoNulPipe', () => {
  const pipe = new NoNulPipe();
  const body = { type: 'body' as const };

  it('passes clean values through unchanged', () => {
    const v = { name: 'Ana', tags: ['a', 'b'], nested: { n: 1, ok: true, none: null } };
    expect(pipe.transform(v, body)).toBe(v);
  });

  it.each([
    ['a top level string', 'a\u0000b'],
    ['an object value', { name: 'a\u0000b' }],
    ['a nested value', { a: { b: [{ c: 'x\u0000' }] } }],
    ['a key', { 'a\u0000b': 1 }],
  ])('rejects NUL in %s', (_label, value) => {
    expect(() => pipe.transform(value, body)).toThrow(new BadRequestException('Text must not contain NUL characters'));
  });

  it('checks query and path values too, but not custom decorators', () => {
    expect(() => pipe.transform({ search: 'a\u0000' }, { type: 'query' })).toThrow(BadRequestException);
    expect(() => pipe.transform('a\u0000', { type: 'param' })).toThrow(BadRequestException);
    expect(pipe.transform('a\u0000', { type: 'custom' })).toBe('a\u0000');
  });

  it('containsNul stops at a sane depth instead of recursing forever', () => {
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    expect(containsNul(loop)).toBe(false);
  });
});
