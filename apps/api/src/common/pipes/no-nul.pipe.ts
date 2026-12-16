import { ArgumentMetadata, BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

export const NUL_MESSAGE = 'Text must not contain NUL characters';

/** True when a string, or any string key or value nested in the value, contains a NUL character. */
export function containsNul(value: unknown, depth = 0): boolean {
  if (typeof value === 'string') return value.includes('\u0000');
  if (depth > 20 || value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some((v) => containsNul(v, depth + 1));
  return Object.entries(value).some(([k, v]) => k.includes('\u0000') || containsNul(v, depth + 1));
}

/**
 * Postgres cannot store a NUL character in text, so one in any body, query or path value would end
 * as a 500. This global pipe runs before validation and answers the standard 400 instead.
 */
@Injectable()
export class NoNulPipe implements PipeTransform {
  transform(value: unknown, metadata: ArgumentMetadata) {
    if (['body', 'query', 'param'].includes(metadata.type) && containsNul(value)) {
      throw new BadRequestException(NUL_MESSAGE);
    }
    return value;
  }
}
