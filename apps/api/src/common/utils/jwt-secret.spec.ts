import { assertValidJwtSecret, JWT_SECRET_PLACEHOLDER } from './jwt-secret';

describe('assertValidJwtSecret', () => {
  it('returns a good secret', () => {
    expect(assertValidJwtSecret('a'.repeat(24))).toBe('a'.repeat(24));
    expect(assertValidJwtSecret('test-secret-not-for-production')).toBe('test-secret-not-for-production');
  });

  it.each([undefined, null, '', '   '])('refuses a missing secret (%p)', (v) => {
    expect(() => assertValidJwtSecret(v)).toThrow(/JWT_SECRET is not set/);
  });

  it('refuses the .env.example placeholder', () => {
    expect(JWT_SECRET_PLACEHOLDER).toBe('change-me-to-a-long-random-string');
    expect(() => assertValidJwtSecret(JWT_SECRET_PLACEHOLDER)).toThrow(/placeholder/);
  });

  it('refuses a short secret and says how long', () => {
    expect(() => assertValidJwtSecret('a'.repeat(23))).toThrow(/too short \(23 characters, at least 24/);
  });

  it('every refusal says how to generate a secret', () => {
    for (const bad of ['', JWT_SECRET_PLACEHOLDER, 'short']) {
      expect(() => assertValidJwtSecret(bad)).toThrow(`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`);
    }
  });
});
