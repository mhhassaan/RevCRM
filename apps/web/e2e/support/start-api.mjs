// Started by Playwright's webServer: reset and seed the browser-test database, then run the built API.
// Refuses to touch any database whose URL does not contain "crm_browser".
import { spawn, execSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const apiDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../../api');
if (!process.env.DATABASE_URL?.includes('crm_browser')) {
  console.error('Refusing to run browser tests: DATABASE_URL must point at the crm_browser database');
  process.exit(1);
}

// `migrate reset` recreates the schema from the migrations and then runs the seed
execSync('npx prisma migrate reset --force --skip-generate', { cwd: apiDir, stdio: 'inherit', env: process.env });

const api = spawn(process.execPath, ['dist/main.js'], { cwd: apiDir, stdio: 'inherit', env: process.env });
api.on('exit', (code) => process.exit(code ?? 0));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => api.kill(sig));
