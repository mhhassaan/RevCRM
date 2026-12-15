import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

/** App-wide setup shared by main.ts and the e2e tests so both behave identically. */
export function configureApp(app: INestApplication) {
  const config = app.get(ConfigService);
  app.setGlobalPrefix('api');
  app.use(cookieParser());
  app.enableCors({ origin: config.get('WEB_ORIGIN') ?? 'http://localhost:3000', credentials: true });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalFilters(new AllExceptionsFilter());
}

export function buildSwaggerDocument(app: INestApplication) {
  const doc = new DocumentBuilder()
    .setTitle('AI-Powered CRM API')
    .setDescription(
      [
        'REST API for the CRM & sales management app: users, leads, companies, contacts, deals, tasks, activities, dashboard metrics and the AI assistant.',
        '',
        '**Authentication:** `POST /api/auth/login` sets an httpOnly `access_token` cookie (used by the web app and by Swagger UI after you log in). You can also send the same JWT as `Authorization: Bearer <token>`.',
        '',
        '**Errors** share one body: `{ statusCode, error, message, path, timestamp }`. Records owned by someone else answer 404 (not 403) so their existence is not revealed.',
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
