// Runs once before all e2e tests: rebuild the crm_test schema from migrations.
import { execSync } from 'child_process';
import { config } from 'dotenv';
import { resolve } from 'path';

export default async function globalSetup() {
  const envFile = resolve(__dirname, '../.env.test');
  config({ path: envFile, override: true });
  if (!process.env.DATABASE_URL?.includes('crm_test')) {
    throw new Error('Refusing to run e2e tests: DATABASE_URL must point at the crm_test database');
  }
  execSync('npx prisma migrate reset --force --skip-seed --skip-generate', {
    cwd: resolve(__dirname, '..'),
    stdio: 'inherit',
    env: { ...process.env },
  });
}
