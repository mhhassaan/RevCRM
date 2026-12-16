import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';

/** The API refuses to boot with an unsafe JWT_SECRET. */
describe('Startup checks (e2e)', () => {
  const original = process.env.JWT_SECRET;
  afterEach(() => {
    process.env.JWT_SECRET = original;
  });

  const boot = () => Test.createTestingModule({ imports: [AppModule] }).compile();

  it.each([
    ['the .env.example placeholder', 'change-me-to-a-long-random-string', /placeholder/],
    ['a short value', 'too-short', /too short/],
    ['an empty value', '', /not set/],
  ])('refuses %s', async (_label, secret, message) => {
    process.env.JWT_SECRET = secret;
    await expect(boot()).rejects.toThrow(message);
    await expect(boot()).rejects.toThrow('randomBytes(32)');
  });

  it('starts with a good secret', async () => {
    process.env.JWT_SECRET = 'a-good-secret-for-this-test-0123456789';
    const moduleRef = await boot();
    await moduleRef.close();
  });
});
