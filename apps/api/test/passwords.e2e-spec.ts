import { Role } from '@prisma/client';
import { E2e, PASSWORD, Who } from './e2e-helpers';

const NEW_PASSWORD = 'Brand-new-pass1';

describe('Passwords (e2e)', () => {
  const t = new E2e();
  let admin: Who;
  let rep: Who;
  let otherRep: Who;

  beforeAll(() => t.boot());
  afterAll(() => t.close());
  beforeEach(async () => {
    await t.wipe();
    admin = await t.makeUser('admin@test.local', Role.ADMIN);
    rep = await t.makeUser('rep@test.local');
    otherRep = await t.makeUser('other@test.local');
  });

  const me = (cookie: string) => t.http().get('/api/auth/me').set('Cookie', cookie);
  const loginWith = (email: string, password: string) => t.http().post('/api/auth/login').send({ email, password });
  const reset = (who: Who, id: string, password: unknown) => t.patch(`/api/users/${id}/password`, who, { password });
  const change = (who: Who, body: object) => t.post('/api/auth/change-password', who, body);

  describe('admin reset: PATCH /users/:id/password', () => {
    it('sets the new password, ends the old sessions and lets the user sign in again', async () => {
      await me(rep.cookie).expect(200);
      const res = await reset(admin, rep.id, NEW_PASSWORD).expect(200);
      expect(res.body.id).toBe(rep.id);
      expect(res.body.passwordHash).toBeUndefined();
      expect(res.body.passwordChangedAt).toBeUndefined();

      await me(rep.cookie).expect(401); // the old session is over
      await loginWith(rep.email, PASSWORD).expect(401);
      const fresh = await loginWith(rep.email, NEW_PASSWORD).expect(200);
      // a login in the same second as the reset works straight away
      await me((fresh.headers['set-cookie'] as unknown as string[])[0].split(';')[0]).expect(200);
    });

    it('does not touch other users, and the admin keeps their session', async () => {
      await reset(admin, rep.id, NEW_PASSWORD).expect(200);
      await me(otherRep.cookie).expect(200);
      await me(admin.cookie).expect(200);
    });

    it('same password rules as creating a user: 8 to 72 characters', async () => {
      for (const bad of ['short', 'x'.repeat(73), '', 12345678, undefined]) {
        await reset(admin, rep.id, bad).expect(400);
      }
      await reset(admin, rep.id, 'x'.repeat(72)).expect(200);
    });

    it('admin only: a rep cannot reset anyone, including themselves', async () => {
      await reset(rep, otherRep.id, NEW_PASSWORD).expect(403);
      await reset(rep, rep.id, NEW_PASSWORD).expect(403);
      await loginWith(otherRep.email, PASSWORD).expect(200); // unchanged
    });

    it('an admin resetting their own password gets 400 (use change password)', async () => {
      const res = await reset(admin, admin.id, NEW_PASSWORD).expect(400);
      expect(res.body.message).toBe('Use Change password for your own account');
    });

    it('404 for an unknown user, 400 for a bad id, 401 without a session', async () => {
      await reset(admin, '00000000-0000-4000-8000-000000000000', NEW_PASSWORD).expect(404);
      await reset(admin, 'not-a-uuid', NEW_PASSWORD).expect(400);
      await t.http().patch(`/api/users/${rep.id}/password`).send({ password: NEW_PASSWORD }).expect(401);
    });

    it('works for an inactive user, who still cannot sign in', async () => {
      await t.patch(`/api/users/${rep.id}/status`, admin, { isActive: false }).expect(200);
      await reset(admin, rep.id, NEW_PASSWORD).expect(200);
      await loginWith(rep.email, NEW_PASSWORD).expect(401);
    });
  });

  describe('self change: POST /auth/change-password', () => {
    it('changes the password, keeps this session (fresh cookie) and ends the others', async () => {
      const otherSession = await t.login(rep.email); // a second browser
      const res = await change(rep, { currentPassword: PASSWORD, newPassword: NEW_PASSWORD }).expect(200);
      expect(res.body).toMatchObject({ id: rep.id, email: rep.email });
      expect(res.body.passwordHash).toBeUndefined();

      const cookie = (res.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
      expect(cookie).toMatch(/^access_token=.+/);
      await me(cookie).expect(200); // the current session carries on with the new cookie
      await me(rep.cookie).expect(401); // the cookie it replaced is over
      await me(otherSession).expect(401);

      await loginWith(rep.email, PASSWORD).expect(401);
      await loginWith(rep.email, NEW_PASSWORD).expect(200);
    });

    it('works for an admin too, who can then change it again', async () => {
      const first = await change(admin, { currentPassword: PASSWORD, newPassword: NEW_PASSWORD }).expect(200);
      const cookie = (first.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
      await t.http().post('/api/auth/change-password').set('Cookie', cookie)
        .send({ currentPassword: NEW_PASSWORD, newPassword: 'Another-pass2' }).expect(200);
    });

    it('wrong current password -> 400 "Current password is wrong", nothing changes', async () => {
      const res = await change(rep, { currentPassword: 'not-it', newPassword: NEW_PASSWORD });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Current password is wrong');
      await me(rep.cookie).expect(200);
      await loginWith(rep.email, PASSWORD).expect(200);
    });

    it('validates the new password and refuses the same one', async () => {
      await change(rep, { currentPassword: PASSWORD, newPassword: 'short' }).expect(400);
      await change(rep, { currentPassword: PASSWORD, newPassword: 'x'.repeat(73) }).expect(400);
      await change(rep, { currentPassword: PASSWORD }).expect(400);
      await change(rep, { newPassword: NEW_PASSWORD }).expect(400);
      await change(rep, { currentPassword: PASSWORD, newPassword: NEW_PASSWORD, role: 'ADMIN' }).expect(400); // no extra fields
      const same = await change(rep, { currentPassword: PASSWORD, newPassword: PASSWORD }).expect(400);
      expect(same.body.message).toMatch(/different/);
    });

    it('needs a session', async () => {
      await t.http().post('/api/auth/change-password').send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD }).expect(401);
    });
  });

  it('a token that predates the change is rejected as a Bearer header too', async () => {
    const token = rep.cookie.replace('access_token=', '');
    await t.http().get('/api/auth/me').set('Authorization', `Bearer ${token}`).expect(200);
    await reset(admin, rep.id, NEW_PASSWORD).expect(200);
    await t.http().get('/api/auth/me').set('Authorization', `Bearer ${token}`).expect(401);
  });
});
