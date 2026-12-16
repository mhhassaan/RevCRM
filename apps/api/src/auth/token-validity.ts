/**
 * Login tokens carry `iat` (issued at, whole seconds). When a password is changed or reset the user
 * gets `passwordChangedAt`, and every token issued before it stops working.
 *
 * Comparing whole seconds keeps it simple and safe: a token is valid only if it was issued in a LATER
 * second than the change. Tokens made in the same second as the change count as old (that is the safe
 * side), so a token made right after the change is stamped one second ahead instead (see issuedAtFor).
 */
const toSeconds = (d: Date) => Math.floor(d.getTime() / 1000);

/** False for a token issued at or before the second of the last password change. */
export function isTokenCurrent(iat: number | undefined, passwordChangedAt: Date | null | undefined): boolean {
  if (!passwordChangedAt) return true;
  return typeof iat === 'number' && iat > toSeconds(passwordChangedAt);
}

/** The `iat` to stamp on a new token: now, but never inside the second of the last password change. */
export function issuedAtFor(passwordChangedAt: Date | null | undefined, now = new Date()): number {
  const nowSeconds = toSeconds(now);
  return passwordChangedAt ? Math.max(nowSeconds, toSeconds(passwordChangedAt) + 1) : nowSeconds;
}
