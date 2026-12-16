import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { configureApp } from '../src/setup';

const PASSWORD = 'Password123!';

describe('Auth & Users (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  // Each test creates its own users after the table is emptied
  const makeUser = (email: string, role: Role = Role.SALES_REP, isActive = true) =>
    prisma.user.create({
      data: { email, name: email.split('@')[0], role, isActive, passwordHash: bcrypt.hashSync(PASSWORD, 4) },
    });

  /** Log in and return the Set-Cookie header value to reuse as a Cookie header. */
  async function loginCookie(email: string) {
    const res = await http().post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);
    return (res.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app); // same pipes/filters/prefix as production
    await app.init();
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    await prisma.leadStatusHistory.deleteMany();
    await prisma.lead.deleteMany();
    await prisma.user.deleteMany();
    await app.close();
  });
  beforeEach(async () => {
    await prisma.leadStatusHistory.deleteMany();
    await prisma.lead.deleteMany(); // a test below leaves a lead behind (users are ON DELETE RESTRICT)
    await prisma.user.deleteMany();
  });

  describe('POST /api/auth/login', () => {
    it('sets an httpOnly access_token cookie and returns the user without passwordHash', async () => {
      await makeUser('admin@test.local', Role.ADMIN);
      const res = await http().post('/api/auth/login').send({ email: 'admin@test.local', password: PASSWORD }).expect(200);
      const cookie = (res.headers['set-cookie'] as unknown as string[])[0];
      expect(cookie).toMatch(/^access_token=/);
      expect(cookie).toMatch(/HttpOnly/i);
      expect(res.body.email).toBe('admin@test.local');
      expect(res.body.passwordHash).toBeUndefined();
    });

    it('rejects a wrong password with 401 and a generic message', async () => {
      await makeUser('admin@test.local', Role.ADMIN);
      const res = await http().post('/api/auth/login').send({ email: 'admin@test.local', password: 'wrong' }).expect(401);
      expect(res.body).toMatchObject({ statusCode: 401, message: 'Invalid email or password', path: '/api/auth/login' });
      expect(res.body.stack).toBeUndefined();
    });

    it('returns the consistent validation error shape (400)', async () => {
      const res = await http().post('/api/auth/login').send({ email: 'not-an-email' }).expect(400);
      expect(res.body.statusCode).toBe(400);
      expect(res.body.error).toBe('Bad Request');
      expect(Array.isArray(res.body.message)).toBe(true);
      expect(res.body.path).toBe('/api/auth/login');
      expect(res.body.timestamp).toBeDefined();
    });

    it('rejects unknown extra fields (forbidNonWhitelisted)', async () => {
      await http().post('/api/auth/login').send({ email: 'a@b.co', password: 'x', role: 'ADMIN' }).expect(400);
    });

    it('does not let a deactivated user log in', async () => {
      await makeUser('off@test.local', Role.SALES_REP, false);
      await http().post('/api/auth/login').send({ email: 'off@test.local', password: PASSWORD }).expect(401);
    });
  });

  describe('GET /api/auth/me', () => {
    it('is 401 without a token', async () => {
      await http().get('/api/auth/me').expect(401);
    });

    it('works with the cookie and with a Bearer token', async () => {
      await makeUser('rep@test.local');
      const cookie = await loginCookie('rep@test.local');
      await http().get('/api/auth/me').set('Cookie', cookie).expect(200).expect((r: any) => expect(r.body.email).toBe('rep@test.local'));
      const token = cookie.replace('access_token=', '');
      await http().get('/api/auth/me').set('Authorization', `Bearer ${token}`).expect(200);
    });

    it('rejects an existing token after the user is deactivated', async () => {
      const rep = await makeUser('rep@test.local');
      const cookie = await loginCookie('rep@test.local');
      await prisma.user.update({ where: { id: rep.id }, data: { isActive: false } });
      await http().get('/api/auth/me').set('Cookie', cookie).expect(401);
    });
  });

  describe('POST /api/auth/logout', () => {
    it('clears the cookie', async () => {
      const res = await http().post('/api/auth/logout').expect(204);
      expect((res.headers['set-cookie'] as unknown as string[])[0]).toMatch(/access_token=;/);
    });
  });

  describe('/api/users', () => {
    it('forbids a sales rep from the admin-only list (403)', async () => {
      await makeUser('rep@test.local');
      const cookie = await loginCookie('rep@test.local');
      await http().get('/api/users').set('Cookie', cookie).expect(403);
      await http().post('/api/users').set('Cookie', cookie).send({ email: 'x@y.co', name: 'X', password: 'Password1' }).expect(403);
    });

    it('lets any signed-in user read /users/options (active users only)', async () => {
      await makeUser('rep@test.local');
      await makeUser('gone@test.local', Role.SALES_REP, false);
      const cookie = await loginCookie('rep@test.local');
      const res = await http().get('/api/users/options').set('Cookie', cookie).expect(200);
      expect(res.body.map((u: any) => u.name)).toEqual(['rep']);
      expect(Object.keys(res.body[0]).sort()).toEqual(['id', 'name', 'role']);
    });

    it('lets an admin create a user, then that user can log in; passwordHash never returned', async () => {
      await makeUser('admin@test.local', Role.ADMIN);
      const cookie = await loginCookie('admin@test.local');
      const res = await http().post('/api/users').set('Cookie', cookie)
        .send({ email: 'New.Rep@Test.local', name: 'New Rep', password: 'Password1' }).expect(201);
      expect(res.body).toMatchObject({ email: 'new.rep@test.local', role: 'SALES_REP', isActive: true });
      expect(res.body.passwordHash).toBeUndefined();
      await http().post('/api/auth/login').send({ email: 'new.rep@test.local', password: 'Password1' }).expect(200);
    });

    it('returns 409 for a duplicate email and 400 for a short password', async () => {
      await makeUser('admin@test.local', Role.ADMIN);
      const cookie = await loginCookie('admin@test.local');
      await http().post('/api/users').set('Cookie', cookie).send({ email: 'ADMIN@test.local', name: 'Dup', password: 'Password1' }).expect(409);
      await http().post('/api/users').set('Cookie', cookie).send({ email: 'ok@test.local', name: 'Ok', password: 'short' }).expect(400);
    });

    it('lists with pagination, search and filters', async () => {
      await makeUser('admin@test.local', Role.ADMIN);
      await makeUser('alice@test.local');
      await makeUser('bob@test.local', Role.SALES_REP, false);
      const cookie = await loginCookie('admin@test.local');

      const all = await http().get('/api/users?pageSize=2').set('Cookie', cookie).expect(200);
      expect(all.body.meta).toEqual({ page: 1, pageSize: 2, total: 3, totalPages: 2 });
      expect(all.body.data).toHaveLength(2);

      const search = await http().get('/api/users?search=ALICE').set('Cookie', cookie).expect(200);
      expect(search.body.data.map((u: any) => u.email)).toEqual(['alice@test.local']);

      const inactive = await http().get('/api/users?isActive=false').set('Cookie', cookie).expect(200);
      expect(inactive.body.data.map((u: any) => u.email)).toEqual(['bob@test.local']);
    });

    it('deactivated user cannot log in; reactivating restores access', async () => {
      await makeUser('admin@test.local', Role.ADMIN);
      const rep = await makeUser('rep@test.local');
      const cookie = await loginCookie('admin@test.local');
      await http().patch(`/api/users/${rep.id}/status`).set('Cookie', cookie).send({ isActive: false }).expect(200);
      await http().post('/api/auth/login').send({ email: 'rep@test.local', password: PASSWORD }).expect(401);
      await http().patch(`/api/users/${rep.id}/status`).set('Cookie', cookie).send({ isActive: true }).expect(200);
      await http().post('/api/auth/login').send({ email: 'rep@test.local', password: PASSWORD }).expect(200);
    });

    it('stops an admin deactivating themselves (400)', async () => {
      const admin = await makeUser('admin@test.local', Role.ADMIN);
      const cookie = await loginCookie('admin@test.local');
      await http().patch(`/api/users/${admin.id}/status`).set('Cookie', cookie).send({ isActive: false }).expect(400);
    });

    it('updates name and role', async () => {
      await makeUser('admin@test.local', Role.ADMIN);
      const rep = await makeUser('rep@test.local');
      const cookie = await loginCookie('admin@test.local');
      const res = await http().patch(`/api/users/${rep.id}`).set('Cookie', cookie).send({ name: 'Renamed', role: 'ADMIN' }).expect(200);
      expect(res.body).toMatchObject({ name: 'Renamed', role: 'ADMIN' });
    });

    it('role changes: not your own, not by a rep, demoting another admin works and keeps their data', async () => {
      const admin = await makeUser('admin@test.local', Role.ADMIN);
      const other = await makeUser('other-admin@test.local', Role.ADMIN);
      const rep = await makeUser('rep@test.local');
      const cookie = await loginCookie('admin@test.local');
      const patchUser = (id: string, body: object, c = cookie) => http().patch(`/api/users/${id}`).set('Cookie', c).send(body);

      const self = await patchUser(admin.id, { role: 'SALES_REP' }).expect(400);
      expect(self.body.message).toMatch(/own role/i);
      await patchUser(admin.id, { name: 'Still admin', role: 'ADMIN' }).expect(200); // same role is not a change
      expect((await prisma.user.findUniqueOrThrow({ where: { id: admin.id } })).role).toBe('ADMIN');

      await patchUser(rep.id, { role: 'SUPERUSER' }).expect(400);
      await http().patch(`/api/users/${other.id}`).set('Cookie', await loginCookie('rep@test.local')).send({ role: 'SALES_REP' }).expect(403);

      // demote the other admin: their leads stay theirs and they lose admin access at once
      await prisma.lead.create({ data: { name: 'Theirs', ownerId: other.id } });
      const otherCookie = await loginCookie('other-admin@test.local');
      await http().get('/api/users').set('Cookie', otherCookie).expect(200);
      await patchUser(other.id, { role: 'SALES_REP' }).expect(200);
      await http().get('/api/users').set('Cookie', otherCookie).expect(403);
      expect(await prisma.lead.count({ where: { ownerId: other.id } })).toBe(1);
    });

    it('returns 400 for an invalid UUID and 404 for an unknown id', async () => {
      await makeUser('admin@test.local', Role.ADMIN);
      const cookie = await loginCookie('admin@test.local');
      await http().patch('/api/users/not-a-uuid/status').set('Cookie', cookie).send({ isActive: false }).expect(400);
      const res = await http().patch('/api/users/00000000-0000-4000-8000-000000000000/status')
        .set('Cookie', cookie).send({ isActive: false }).expect(404);
      expect(res.body).toMatchObject({ statusCode: 404, error: 'Not Found' });
      await http().patch('/api/users/00000000-0000-4000-8000-000000000000').set('Cookie', cookie).send({ name: 'x' }).expect(404);
    });
  });
});
