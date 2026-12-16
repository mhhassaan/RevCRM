/** The value shipped in apps/api/.env.example. Never accepted. */
export const JWT_SECRET_PLACEHOLDER = 'change-me-to-a-long-random-string';
export const JWT_SECRET_MIN_LENGTH = 24;

const HOW_TO_GENERATE = `Generate one with: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`;

/**
 * Returns the secret that signs login tokens, or throws a clear error when it is missing, still the
 * placeholder from .env.example, or too short to be safe. Called at startup so the API refuses to boot
 * with a guessable secret, instead of quietly accepting forged tokens.
 */
export function assertValidJwtSecret(secret: string | undefined | null): string {
  const value = secret?.trim();
  if (!value) throw new Error(`JWT_SECRET is not set. Put a long random value in apps/api/.env. ${HOW_TO_GENERATE}`);
  if (value === JWT_SECRET_PLACEHOLDER) {
    throw new Error(`JWT_SECRET is still the placeholder from .env.example, so anyone could sign a login token. ${HOW_TO_GENERATE}`);
  }
  if (value.length < JWT_SECRET_MIN_LENGTH) {
    throw new Error(`JWT_SECRET is too short (${value.length} characters, at least ${JWT_SECRET_MIN_LENGTH} are needed). ${HOW_TO_GENERATE}`);
  }
  return value;
}
