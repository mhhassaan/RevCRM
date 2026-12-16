// `npm run test:browser`: rebuild the API and the web app for the browser-test ports, then run Playwright.
// The Next rewrite (/api/* -> API) is baked in at BUILD time, so the web app must be built with the
// test API's URL. This overwrites apps/web/.next: run `npm run build` again afterwards for a normal build.
import { execSync } from 'node:child_process';

const run = (cmd, env = {}) => execSync(cmd, { stdio: 'inherit', env: { ...process.env, ...env } });

run('npm run build -w apps/api');
run('npm run build -w apps/web', { API_URL: 'http://localhost:4100' });
execSync(`npm exec -w apps/web -- playwright test ${process.argv.slice(2).join(' ')}`.trim(), { stdio: 'inherit' });
