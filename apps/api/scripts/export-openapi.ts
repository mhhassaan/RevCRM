// Writes the generated OpenAPI spec to docs/openapi.json. Usage: npm run openapi:export
// Uses the compiled output in dist/ (tsx/esbuild cannot emit the decorator metadata Nest's DI needs),
// so run it through `npm run openapi:export`, which builds first.
// Boots the Nest app without listening or connecting to the database (app.init() is never called).
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { mkdirSync, writeFileSync } from 'fs';
import { dirname, resolve } from 'path';

async function main() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { AppModule } = require('../dist/app.module');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { buildSwaggerDocument, configureApp } = require('../dist/setup');
  // Placeholders so the script works without a .env file; nothing is read from or written to the DB.
  process.env.DATABASE_URL ??= 'postgresql://user:pass@localhost:5432/crm';
  process.env.JWT_SECRET ??= 'openapi-export-only-not-a-real-secret';
  const app = await NestFactory.create(AppModule, { logger: ["error"] });
  configureApp(app);
  const out = resolve(__dirname, '../../../docs/openapi.json');
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(buildSwaggerDocument(app), null, 2) + '\n');
  console.log(`OpenAPI spec written to ${out}`);
  await app.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
