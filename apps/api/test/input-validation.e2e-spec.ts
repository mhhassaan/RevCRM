import { Role } from '@prisma/client';
import { DAY, E2e, Who } from './e2e-helpers';

/** Date inputs and NUL characters must answer 400, never 500. */
describe('Input validation: dates and NUL characters (e2e)', () => {
  const t = new E2e();
  let admin: Who;
  let lead: { id: string };

  beforeAll(() => t.boot());
  afterAll(() => t.close());
  beforeEach(async () => {
    await t.wipe();
    admin = await t.makeUser('admin@test.local', Role.ADMIN);
    lead = await t.prisma.lead.create({ data: { name: 'Lead', ownerId: admin.id } });
  });

  const BAD_DATES = ['2026-W10', '2026-365', '20261231', '0000-01-01', '1899-12-31', '2101-01-01', '9999-12-31', '2026-02-30', 'tomorrow', '2026-12-31T10:00:00'];
  const GOOD_DATES = ['2026-12-31', '2026-12-31T09:00:00.000Z', '2026-12-31T09:00:00+05:00'];

  describe('task dueDate', () => {
    it.each(BAD_DATES)('create with %s -> 400', async (dueDate) => {
      const res = await t.post('/api/tasks', admin, { title: 'T', dueDate, leadId: lead.id });
      expect(res.status).toBe(400);
      expect(res.body.message.join(' ')).toMatch(/dueDate must be a valid date/);
    });
    it.each(GOOD_DATES)('create with %s -> 201', async (dueDate) => {
      await t.post('/api/tasks', admin, { title: 'T', dueDate, leadId: lead.id }).expect(201);
    });
    it('update with a bad date -> 400, and the lead list still works', async () => {
      const task = (await t.post('/api/tasks', admin, { title: 'T', dueDate: '2026-12-31', leadId: lead.id }).expect(201)).body;
      await t.patch(`/api/tasks/${task.id}`, admin, { dueDate: '0000-01-01' }).expect(400);
      await t.get('/api/leads', admin).expect(200);
      await t.get('/api/tasks', admin).expect(200);
    });
  });

  describe('deal expectedCloseDate', () => {
    it.each(BAD_DATES)('create with %s -> 400', async (expectedCloseDate) => {
      const res = await t.post('/api/deals', admin, { title: 'D', value: 10, leadId: lead.id, expectedCloseDate });
      expect(res.status).toBe(400);
    });
    it.each(GOOD_DATES)('create with %s -> 201', async (expectedCloseDate) => {
      await t.post('/api/deals', admin, { title: 'D', value: 10, leadId: lead.id, expectedCloseDate }).expect(201);
    });
    it('update with a bad date -> 400; null clears it', async () => {
      const deal = (await t.post('/api/deals', admin, { title: 'D', value: 10, leadId: lead.id, expectedCloseDate: '2026-12-31' }).expect(201)).body;
      await t.patch(`/api/deals/${deal.id}`, admin, { expectedCloseDate: '2026-W10' }).expect(400);
      const cleared = await t.patch(`/api/deals/${deal.id}`, admin, { expectedCloseDate: null }).expect(200);
      expect(cleared.body.expectedCloseDate).toBeNull();
    });
  });

  describe('dashboard from / to', () => {
    it.each(['summary', 'trends'])('%s answers 400 for every bad form', async (endpoint) => {
      for (const bad of [...BAD_DATES, '2026-12-31T00:00:00Z']) {
        for (const param of ['from', 'to']) {
          const res = await t.get(`/api/dashboard/${endpoint}?${param}=${encodeURIComponent(bad)}`, admin);
          expect([bad, param, res.status]).toEqual([bad, param, 400]);
        }
      }
    });
    it('a good range still works', async () => {
      await t.get('/api/dashboard/summary?from=2026-01-01&to=2026-01-31', admin).expect(200);
      await t.get('/api/dashboard/trends?from=2026-01-01&to=2026-01-31', admin).expect(200);
    });
  });

  describe('NUL characters', () => {
    const NUL_MESSAGE = 'Text must not contain NUL characters';

    it.each([
      ['lead', '/api/leads', { name: 'a\u0000b' }],
      ['lead notes', '/api/leads', { name: 'ok', notes: 'x\u0000' }],
      ['company', '/api/companies', { name: 'a\u0000b' }],
      ['contact', '/api/contacts', { firstName: 'a\u0000', lastName: 'b' }],
      ['deal', '/api/deals', { title: 'a\u0000b', value: 1, leadId: '00000000-0000-4000-8000-000000000000' }],
      ['task', '/api/tasks', { title: 'a\u0000b', dueDate: '2026-12-31' }],
      ['user', '/api/users', { name: 'a\u0000b', email: 'nul@test.local', password: 'Password123!' }],
      ['login', '/api/auth/login', { email: 'a\u0000@test.local', password: 'x' }],
    ])('POST %s with a NUL -> 400 standard body', async (_what, path, body) => {
      const res = await t.post(path, admin, body);
      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ statusCode: 400, error: 'Bad Request', message: NUL_MESSAGE, path });
    });

    it('PATCH a field with a NUL -> 400, nothing saved', async () => {
      await t.patch(`/api/leads/${lead.id}`, admin, { name: 'a\u0000b' }).expect(400);
      expect((await t.prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).name).toBe('Lead');
    });

    it.each(['/api/leads', '/api/deals', '/api/tasks', '/api/companies', '/api/contacts', '/api/users'])(
      'GET %s?search=a%%00b -> 400',
      async (path) => {
        const res = await t.get(`${path}?search=a%00b`, admin);
        expect(res.status).toBe(400);
        expect(res.body.message).toBe(NUL_MESSAGE);
      },
    );

    it('a CSV import body with a NUL -> 400', async () => {
      const res = await t.post('/api/leads/import', admin, { csv: 'Name\na\u0000b\n', dryRun: true });
      expect(res.status).toBe(400);
    });

    it('normal text, including unicode, still works', async () => {
      await t.post('/api/leads', admin, { name: 'Zoe é中😀' }).expect(201);
      await t.get('/api/leads?search=Zoe', admin).expect(200);
    });
  });

  describe('names and titles are trimmed and cannot be blank', () => {
    const ZERO = '00000000-0000-4000-8000-000000000000';
    it.each([
      ['user name', '/api/users', { email: 'blank@test.local', password: 'Password123!' }, 'name'],
      ['lead name', '/api/leads', {}, 'name'],
      ['company name', '/api/companies', {}, 'name'],
      ['contact first name', '/api/contacts', { lastName: 'Ok' }, 'firstName'],
      ['contact last name', '/api/contacts', { firstName: 'Ok' }, 'lastName'],
      ['deal title', '/api/deals', { value: 1, leadId: ZERO }, 'title'],
      ['task title', '/api/tasks', { dueDate: '2026-12-31', leadId: ZERO }, 'title'],
    ])('%s: whitespace only -> 400', async (_what, path, rest, field) => {
      const res = await t.post(path, admin, { ...rest, [field]: '   \t ' });
      expect(res.status).toBe(400);
      expect(res.body.message.join(' ')).toContain(`${field} should not be empty`);
    });

    it('surrounding spaces are removed when saving, for create and update', async () => {
      const created = (await t.post('/api/users', admin, { name: '  Ana Rep  ', email: 'ana@test.local', password: 'Password123!' }).expect(201)).body;
      expect(created.name).toBe('Ana Rep');
      expect((await t.patch(`/api/users/${created.id}`, admin, { name: '  Ana B  ' }).expect(200)).body.name).toBe('Ana B');
      await t.patch(`/api/users/${created.id}`, admin, { name: '   ' }).expect(400);
      expect((await t.post('/api/leads', admin, { name: '  Zed  ' }).expect(201)).body.name).toBe('Zed');
      expect((await t.post('/api/companies', admin, { name: '  Acme  ' }).expect(201)).body.name).toBe('Acme');
      expect((await t.post('/api/contacts', admin, { firstName: ' A ', lastName: ' B ' }).expect(201)).body).toMatchObject({ firstName: 'A', lastName: 'B' });
      expect((await t.post('/api/deals', admin, { title: '  Deal  ', value: 1, leadId: lead.id }).expect(201)).body.title).toBe('Deal');
      expect((await t.post('/api/tasks', admin, { title: '  Task  ', dueDate: '2026-12-31', leadId: lead.id }).expect(201)).body.title).toBe('Task');
    });
  });

  it('keeps the clock sane: a due date a day ahead is accepted', async () => {
    await t.post('/api/tasks', admin, { title: 'T', dueDate: new Date(Date.now() + DAY).toISOString(), leadId: lead.id }).expect(201);
  });
});
