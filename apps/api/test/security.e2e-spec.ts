import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AI_PROVIDER } from '../src/ai/ai.provider';
import { PrismaService } from '../src/prisma/prisma.service';
import { configureApp, setupSwagger } from '../src/setup';

const PASSWORD = 'Password123!';

/**
 * Security hardening: helmet headers and rate limiting.
 *
 * .env.test raises every limit so the other suites can never hit a 429. This suite overrides them
 * with tiny values *before* it builds its own app (the limits are read at request time / module
 * creation), and restores the previous values afterwards, so it is the only place where
 * throttling is actually exercised.
 */
const LIMITS = { THROTTLE_LIMIT: '8', THROTTLE_TTL_MS: '60000', THROTTLE_LOGIN_LIMIT: '5', THROTTLE_AI_LIMIT: '3', TRUST_PROXY: '1' };

describe('Security: helmet + rate limiting (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let leadId: string;
  const saved: Record<string, string | undefined> = {};
  const provider = { model: 'mock-model', complete: jest.fn() };
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    for (const [k, v] of Object.entries(LIMITS)) {
      saved[k] = process.env[k];
      process.env[k] = v;
    }
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AI_PROVIDER).useValue(provider)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    setupSwagger(app);
    await app.init();
    prisma = app.get(PrismaService);

    await prisma.notification.deleteMany();
    await prisma.automationRun.deleteMany();
    await prisma.activity.deleteMany();
    await prisma.task.deleteMany();
    await prisma.dealStageHistory.deleteMany();
    await prisma.deal.deleteMany();
    await prisma.leadStatusHistory.deleteMany();
    await prisma.lead.deleteMany();
    await prisma.user.deleteMany();
    const rep = await prisma.user.create({
      data: { email: 'rep@test.local', name: 'Rep', role: Role.SALES_REP, passwordHash: bcrypt.hashSync(PASSWORD, 4) },
    });
    leadId = (await prisma.lead.create({ data: { name: 'Jane Doe', ownerId: rep.id } })).id;
  });

  afterAll(async () => {
    await prisma.leadStatusHistory.deleteMany();
    await prisma.lead.deleteMany();
    await prisma.user.deleteMany();
    await app.close();
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  describe('security headers', () => {
    it('sends helmet headers and hides X-Powered-By', async () => {
      const res = await http().get('/api/auth/me').expect(401);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-frame-options']).toBeDefined();
      expect(res.headers['content-security-policy']).toContain("default-src 'self'");
      expect(res.headers['strict-transport-security']).toBeDefined();
      expect(res.headers['x-powered-by']).toBeUndefined();
    });

    it('still serves Swagger UI under the CSP', async () => {
      const res = await http().get('/api/docs').expect(200);
      expect(res.text).toContain('swagger-ui');
      await http().get('/api/docs-json').expect(200);
    });
  });

  describe('rate limiting', () => {
    it('limits POST /api/auth/login (5/min) with the standard error body and Retry-After', async () => {
      for (let i = 0; i < 5; i++) {
        await http().post('/api/auth/login').send({ email: 'rep@test.local', password: 'wrong' }).expect(401);
      }
      const res = await http().post('/api/auth/login').send({ email: 'rep@test.local', password: 'wrong' }).expect(429);
      expect(res.body).toMatchObject({
        statusCode: 429,
        error: 'Too Many Requests',
        message: 'Too many login attempts, try again in a minute',
        path: '/api/auth/login',
      });
      expect(typeof res.body.timestamp).toBe('string');
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);

      // Even the correct password is refused while blocked: guessing gets no extra information
      await http().post('/api/auth/login').send({ email: 'rep@test.local', password: PASSWORD }).expect(429);
    });

    it('counts clients separately by IP (X-Forwarded-For with TRUST_PROXY=1)', async () => {
      // 127.0.0.1 is already blocked above; another client is not
      await http().post('/api/auth/login').set('X-Forwarded-For', '203.0.113.7').send({ email: 'rep@test.local', password: PASSWORD }).expect(200);
    });

    it('limits the AI endpoints (3/min here) and never reaches the provider when blocked', async () => {
      provider.complete.mockResolvedValue(JSON.stringify({ summary: 'ok', followUps: [] }));
      const login = await http().post('/api/auth/login').set('X-Forwarded-For', '203.0.113.50').send({ email: 'rep@test.local', password: PASSWORD }).expect(200);
      const cookie = (login.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
      const call = () => http().post(`/api/ai/leads/${leadId}/summary`).set('Cookie', cookie);

      for (let i = 0; i < 3; i++) await call().expect(200);
      const res = await call().expect(429);
      expect(res.body).toMatchObject({ statusCode: 429, error: 'Too Many Requests', message: 'Too many AI requests, try again in a minute' });
      expect(res.headers['retry-after']).toBeDefined();
      expect(provider.complete).toHaveBeenCalledTimes(3);

      // The email-draft route is a separate handler with its own counter
      await http().post(`/api/ai/leads/${leadId}/email-draft`).set('Cookie', cookie).send({}).expect((r) => expect(r.status).not.toBe(429));
    });

    it('limits POST /api/auth/change-password like login (5/min, own counter) and a wrong current password is a 400 until then', async () => {
      const login = await http().post('/api/auth/login').set('X-Forwarded-For', '203.0.113.90').send({ email: 'rep@test.local', password: PASSWORD }).expect(200);
      const cookie = (login.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
      const change = () => http().post('/api/auth/change-password').set('Cookie', cookie).set('X-Forwarded-For', '203.0.113.90')
        .send({ currentPassword: 'not-the-password', newPassword: 'Brand-new-pass1' });
      for (let i = 0; i < 5; i++) await change().expect(400);
      const res = await change().expect(429);
      expect(res.body).toMatchObject({ statusCode: 429, message: 'Too many attempts, try again in a minute', path: '/api/auth/change-password' });
    });

    it('applies the general limit (8 here) to every other route', async () => {
      for (let i = 0; i < 8; i++) await http().get('/api/auth/me').set('X-Forwarded-For', '198.51.100.9').expect(401);
      const res = await http().get('/api/auth/me').set('X-Forwarded-For', '198.51.100.9').expect(429);
      expect(res.body).toMatchObject({ statusCode: 429, error: 'Too Many Requests', message: 'Too many requests, please slow down and try again shortly' });
    });
  });
});
