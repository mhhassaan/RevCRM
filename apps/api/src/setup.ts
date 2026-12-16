import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { json, NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { assertValidJwtSecret } from './common/utils/jwt-secret';
import { assertValidAppTimeZone, timeZoneMiddleware } from './common/utils/timezone';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { NoNulPipe } from './common/pipes/no-nul.pipe';

/** App-wide setup shared by main.ts and the e2e tests so both behave identically. */
export function configureApp(app: INestApplication) {
  const config = app.get(ConfigService);
  assertValidAppTimeZone(); // fail fast on a bad APP_TIMEZONE
  assertValidJwtSecret(config.get('JWT_SECRET')); // ... and on a missing, placeholder or short JWT_SECRET
  app.setGlobalPrefix('api');
  // Security headers (CSP, nosniff, frameguard, HSTS, referrer policy, ...). helmet's default CSP
  // is compatible with Swagger UI at /api/docs (it only needs same-origin scripts/styles + data: images).
  app.use(helmet());
  // Which zone decides "which day" for this request: APP_TIMEZONE, else the browser's X-Time-Zone, else UTC
  app.use(timeZoneMiddleware);
  // Only when the API sits behind a proxy (the Next.js rewrite, nginx, ...): number of trusted hops,
  // so req.ip (used by the rate limiter) is the real client and not the proxy. Never enable it when
  // the API is directly reachable, clients could then spoof X-Forwarded-For to dodge the limits.
  const trustProxy = Number(config.get('TRUST_PROXY'));
  if (trustProxy > 0) (app as NestExpressApplication).set('trust proxy', trustProxy);
  // CSV import posts the file as JSON text (max 1 MB + JSON escaping). Nest's default 100 kb body limit
  // stays for every other route; these parsers run first on the import paths only and mark the body
  // as parsed, so the default parser skips them.
  // (Wrapped in an arrow function on purpose: Nest skips its default parser when it finds a middleware
  // named "jsonParser" already registered, which would leave every other route without a body parser.)
  const importJson = json({ limit: '2mb' });
  app.use(['/api/leads/import', '/api/contacts/import', '/api/companies/import'], (req: Request, res: Response, next: NextFunction) => importJson(req, res, next));
  app.use(cookieParser());
  app.enableCors({ origin: config.get('WEB_ORIGIN') ?? 'http://localhost:3000', credentials: true });
  // NoNulPipe first: Postgres rejects NUL characters, so they must be a 400 before anything reaches Prisma
  app.useGlobalPipes(new NoNulPipe(), new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalFilters(new AllExceptionsFilter());
}

export function buildSwaggerDocument(app: INestApplication) {
  const doc = new DocumentBuilder()
    .setTitle('RevCRM API')
    .setDescription(
      [
        'REST API for RevCRM, the AI-powered CRM & sales management app: users, leads, companies, contacts, deals, tasks, activities, dashboard metrics and the AI assistant.',
        '',
        '**Authentication:** `POST /api/auth/login` sets an httpOnly `access_token` cookie (used by the web app and by Swagger UI after you log in). You can also send the same JWT as `Authorization: Bearer <token>`.',
        '',
        '**Errors** share one body: `{ statusCode, error, message, path, timestamp }`. Records owned by someone else answer 404 (not 403) so their existence is not revealed.',
        '',
        '**Rate limits:** every route allows 120 requests per minute per client (`THROTTLE_LIMIT`), login 5 per minute and the AI endpoints 10 per minute. Over the limit the API answers `429` with the usual error body and a `Retry-After` header (seconds).',
        '',
        '**Lists** return `{ data, meta: { page, pageSize, total, totalPages } }` and accept `page`, `pageSize` (max 100), `sortBy` (whitelisted), `sortOrder` and filters.',
      ].join('\n'),
    )
    .setVersion('1.0.0')
    .addCookieAuth('access_token')
    .addBearerAuth()
    .build();
  return SwaggerModule.createDocument(app, doc);
}

export function setupSwagger(app: INestApplication) {
  SwaggerModule.setup('api/docs', app, buildSwaggerDocument(app), { jsonDocumentUrl: 'api/docs-json' });
}
