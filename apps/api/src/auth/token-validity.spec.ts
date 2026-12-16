import { isTokenCurrent, issuedAtFor } from './token-validity';

const changedAt = new Date('2026-12-16T10:00:00.400Z');
const sec = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);

describe('token validity after a password change', () => {
  it('every token is valid when the password was never changed', () => {
    expect(isTokenCurrent(sec('2020-01-01T00:00:00Z'), null)).toBe(true);
    expect(isTokenCurrent(undefined, null)).toBe(true);
  });

  it('a token from before the change, or from the same second, is not valid', () => {
    expect(isTokenCurrent(sec('2026-12-16T09:59:59Z'), changedAt)).toBe(false);
    expect(isTokenCurrent(sec('2026-12-16T10:00:00Z'), changedAt)).toBe(false);
  });

  it('a token from a later second is valid', () => {
    expect(isTokenCurrent(sec('2026-12-16T10:00:01Z'), changedAt)).toBe(true);
    expect(isTokenCurrent(sec('2026-12-16T18:00:00Z'), changedAt)).toBe(true);
  });

  it('a token without iat is not valid once the password changed', () => {
    expect(isTokenCurrent(undefined, changedAt)).toBe(false);
  });

  it('a token stamped by issuedAtFor is always valid, even in the second of the change', () => {
    const sameSecond = new Date('2026-12-16T10:00:00.900Z');
    const iat = issuedAtFor(changedAt, sameSecond);
    expect(iat).toBe(sec('2026-12-16T10:00:01Z'));
    expect(isTokenCurrent(iat, changedAt)).toBe(true);
  });

  it('issuedAtFor is simply "now" when there is no recent change', () => {
    const now = new Date('2026-12-16T12:00:00.500Z');
    expect(issuedAtFor(null, now)).toBe(sec('2026-12-16T12:00:00Z'));
    expect(issuedAtFor(changedAt, now)).toBe(sec('2026-12-16T12:00:00Z'));
  });
});
