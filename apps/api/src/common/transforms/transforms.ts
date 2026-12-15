import { Transform } from 'class-transformer';

/** Trim a string; leave other types alone so the validators can complain about them. */
export const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

/** Trim a string and turn "" into null (lets clients clear an optional field with PATCH). */
export const TrimOrNull = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() || null : value));

/** Like TrimOrNull but also lower-cases (for emails). */
export const LowerTrimOrNull = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() || null : value));

/** Query strings are text: "true"/"false" -> boolean so @IsBoolean() works. */
export const ToBoolean = () =>
  Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value));
