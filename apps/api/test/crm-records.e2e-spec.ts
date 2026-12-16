import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { configureApp } from '../src/setup';

const PASSWORD = 'Password123!';
const ZERO_UUID = '00000000-0000-4000-8000-000000000000';

describe('Leads, Companies, Contacts (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  let admin: { id: string; cookie: string };
  let repA: { id: string; cookie: string };
  let repB: { id: string; cookie: string };
  let inactive: { id: string };

  async function makeUser(email: string, role: Role = Role.SALES_REP, isActive = true) {
    const u = await prisma.user.create({
      data: { email, name: email.split('@')[0], role, isActive, passwordHash: bcrypt.hashSync(PASSWORD, 4) },
    });
    const res = await http().post('/api/auth/login').send({ email, password: PASSWORD });
    return { id: u.id, cookie: isActive ? (res.headers['set-cookie'] as unknown as string[])[0].split(';')[0] : '' };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });
  // Children first because every FK is ON DELETE RESTRICT
  async function wipe() {
    await prisma.notification.deleteMany();
    await prisma.activity.deleteMany();
    await prisma.task.deleteMany();
    await prisma.deal.deleteMany();
    await prisma.leadStatusHistory.deleteMany();
    await prisma.lead.deleteMany();
    await prisma.contact.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  }
  // Leave an empty DB behind so other spec files (which only clear users) are not blocked by FKs
  afterAll(async () => {
    await wipe();
    await app.close();
  });

  beforeEach(async () => {
    await wipe();
    admin = await makeUser('admin@test.local', Role.ADMIN);
    repA = await makeUser('repa@test.local');
    repB = await makeUser('repb@test.local');
    inactive = await makeUser('gone@test.local', Role.SALES_REP, false);
  });

  const post = (path: string, who: { cookie: string }, body: object) => http().post(path).set('Cookie', who.cookie).send(body);
  const patch = (path: string, who: { cookie: string }, body: object) => http().patch(path).set('Cookie', who.cookie).send(body);
  const get = (path: string, who: { cookie: string }) => http().get(path).set('Cookie', who.cookie);

  describe('Leads', () => {
    it('requires authentication', async () => {
      await http().get('/api/leads').expect(401);
    });

    it('create -> get -> update -> archive -> restore happy path', async () => {
      const created = await post('/api/leads', repA, { name: '  Jane Doe ', email: ' Jane@Acme.COM ', source: 'REFERRAL', priority: 'HIGH' }).expect(201);
      expect(created.body).toMatchObject({ name: 'Jane Doe', email: 'jane@acme.com', status: 'NEW', ownerId: repA.id, source: 'REFERRAL' });
      const id = created.body.id;

      const detail = await get(`/api/leads/${id}`, repA).expect(200);
      expect(detail.body.owner).toEqual({ id: repA.id, name: 'repa' });
      expect(detail.body).toMatchObject({ deals: [], activities: [] });
      // a new lead gets exactly one automatic First contact task, and nothing else
      expect(detail.body.tasks).toHaveLength(1);
      expect(detail.body.tasks[0]).toMatchObject({ title: 'First contact: Jane Doe', source: 'AUTOMATION', assigneeId: repA.id });

      const updated = await patch(`/api/leads/${id}`, repA, { status: 'CONTACTED', notes: 'Called her' }).expect(200);
      expect(updated.body).toMatchObject({ status: 'CONTACTED', notes: 'Called her' });

      await post(`/api/leads/${id}/archive`, repA, {}).expect(200);
      expect((await get('/api/leads', repA).expect(200)).body.data).toHaveLength(0);
      expect((await get('/api/leads?includeArchived=true', repA).expect(200)).body.data).toHaveLength(1);

      const restored = await post(`/api/leads/${id}/restore`, repA, {}).expect(200);
      expect(restored.body.archivedAt).toBeNull();
      expect((await get('/api/leads', repA).expect(200)).body.data).toHaveLength(1);
    });

    it('lead detail includes deals, activities (newest first) and tasks', async () => {
      const lead = (await post('/api/leads', repA, { name: 'Detail Lead' })).body;
      await prisma.deal.create({ data: { title: 'Big deal', value: 1234.5, leadId: lead.id, ownerId: repA.id } });
      await prisma.activity.createMany({
        data: [
          { body: 'first', leadId: lead.id, authorId: repA.id, createdAt: new Date('2026-01-01') },
          { body: 'second', leadId: lead.id, authorId: repA.id, createdAt: new Date('2026-02-01') },
        ],
      });
      await prisma.task.create({ data: { title: 'Call', dueDate: new Date(), assigneeId: repA.id, leadId: lead.id } });
      const res = await get(`/api/leads/${lead.id}`, repA).expect(200);
      expect(res.body.deals[0]).toMatchObject({ title: 'Big deal', value: 1234.5, stage: 'NEW_OPPORTUNITY' });
      expect(res.body.activities.map((a: any) => a.body)).toEqual(['second', 'first']);
      expect(res.body.activities[0].author.name).toBe('repa');
      expect(res.body.tasks[0].assignee.name).toBe('repa');
    });

    it('search matches phone, typed company name and linked company name; reps only find their own', async () => {
      const company = (await post('/api/companies', repA, { name: 'Linked Industries' })).body;
      await post('/api/leads', repA, { name: 'By phone', phone: '+44 7700 900123' });
      await post('/api/leads', repA, { name: 'By typed company', companyName: 'Typed Widgets' });
      await post('/api/leads', repA, { name: 'By linked company', companyId: company.id });
      await post('/api/leads', repB, { name: 'Not mine', companyName: 'Typed Widgets', phone: '+44 7700 900123' });
      const names = async (q: string, who = repA) => (await get(`/api/leads?search=${encodeURIComponent(q)}`, who)).body.data.map((l: any) => l.name);
      expect(await names('900123')).toEqual(['By phone']);
      expect(await names('typed widg')).toEqual(['By typed company']);
      expect(await names('LINKED ind')).toEqual(['By linked company']);
      expect(await names('typed widg', admin)).toHaveLength(2);
      const csv = await get(`/api/leads/export?search=${encodeURIComponent('linked')}`, repA).expect(200);
      expect(csv.text).toContain('By linked company');
      expect(csv.text).not.toContain('By phone');
    });

    it('search, filters and pagination meta', async () => {
      for (let i = 1; i <= 5; i++) {
        await post('/api/leads', repA, { name: `Alpha ${i}`, email: `alpha${i}@x.co`, status: i <= 2 ? 'QUALIFIED' : 'NEW', source: 'WEBSITE' });
      }
      await post('/api/leads', repA, { name: 'Beta', email: 'beta@zed.co', priority: 'LOW' });

      const all = await get('/api/leads?pageSize=4&page=2&sortBy=name&sortOrder=asc', repA).expect(200);
      expect(all.body.meta).toEqual({ page: 2, pageSize: 4, total: 6, totalPages: 2 });
      expect(all.body.data).toHaveLength(2);

      expect((await get('/api/leads?search=ALPHA', repA)).body.meta.total).toBe(5);
      expect((await get('/api/leads?search=zed.co', repA)).body.data[0].name).toBe('Beta'); // email match
      expect((await get('/api/leads?status=QUALIFIED', repA)).body.meta.total).toBe(2);
      expect((await get('/api/leads?priority=LOW', repA)).body.meta.total).toBe(1);
      expect((await get('/api/leads?source=WEBSITE&status=NEW', repA)).body.meta.total).toBe(3);
      await get('/api/leads?sortBy=password', repA).expect(400); // not whitelisted
      await get('/api/leads?pageSize=1000', repA).expect(400);
    });

    it('reps only see their own leads; admin sees all and can filter by owner', async () => {
      await post('/api/leads', repA, { name: 'A lead' });
      await post('/api/leads', repB, { name: 'B lead' });
      expect((await get('/api/leads', repA)).body.data.map((l: any) => l.name)).toEqual(['A lead']);
      // ownerId filter is ignored for reps
      expect((await get(`/api/leads?ownerId=${repB.id}`, repA)).body.data.map((l: any) => l.name)).toEqual(['A lead']);
      expect((await get('/api/leads', admin)).body.meta.total).toBe(2);
      const filtered = await get(`/api/leads?ownerId=${repB.id}`, admin);
      expect(filtered.body.data.map((l: any) => l.name)).toEqual(['B lead']);
      expect(filtered.body.data[0].owner.name).toBe('repb');
    });

    it("rep A gets 404 on rep B's lead for GET, PATCH and archive", async () => {
      const lead = (await post('/api/leads', repB, { name: 'Secret' })).body;
      await get(`/api/leads/${lead.id}`, repA).expect(404);
      await patch(`/api/leads/${lead.id}`, repA, { name: 'Hacked' }).expect(404);
      await post(`/api/leads/${lead.id}/archive`, repA, {}).expect(404);
      await post(`/api/leads/${lead.id}/restore`, repA, {}).expect(404);
      expect((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).name).toBe('Secret');
      await get(`/api/leads/${lead.id}`, admin).expect(200);
    });

    it('a rep cannot set ownerId to someone else (403) on create or update', async () => {
      await post('/api/leads', repA, { name: 'X', ownerId: repB.id }).expect(403);
      const lead = (await post('/api/leads', repA, { name: 'Mine' })).body;
      await patch(`/api/leads/${lead.id}`, repA, { ownerId: repB.id }).expect(403);
      expect((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).ownerId).toBe(repA.id);
    });

    it('admin reassigns a lead; the old owner loses access; inactive target is rejected', async () => {
      const lead = (await post('/api/leads', repA, { name: 'Move me' })).body;
      const res = await patch(`/api/leads/${lead.id}`, admin, { ownerId: repB.id }).expect(200);
      expect(res.body.owner.id).toBe(repB.id);
      await get(`/api/leads/${lead.id}`, repA).expect(404);
      await get(`/api/leads/${lead.id}`, repB).expect(200);

      const bad = await patch(`/api/leads/${lead.id}`, admin, { ownerId: inactive.id }).expect(400);
      expect(bad.body.message).toMatch(/inactive/i);
      const created = await post('/api/leads', admin, { name: 'By admin', ownerId: repA.id }).expect(201);
      expect(created.body.ownerId).toBe(repA.id);
    });

    it('validation errors use the consistent error shape', async () => {
      const res = await post('/api/leads', repA, { name: '', email: 'nope', status: 'WHATEVER', source: 'FAX' }).expect(400);
      expect(res.body).toMatchObject({ statusCode: 400, error: 'Bad Request', path: '/api/leads' });
      expect(res.body.timestamp).toBeDefined();
      expect(res.body.message).toEqual(expect.arrayContaining([expect.stringMatching(/email/), expect.stringMatching(/status/), expect.stringMatching(/name/)]));
      await post('/api/leads', repA, { name: 'x', isAdmin: true }).expect(400); // unknown field
      await post('/api/leads', repA, { email: 'a@b.co' }).expect(400); // name required
    });

    it('invalid UUID in the path -> 400, unknown id -> 404', async () => {
      await get('/api/leads/not-a-uuid', repA).expect(400);
      await patch('/api/leads/not-a-uuid', repA, { name: 'x' }).expect(400);
      await get(`/api/leads/${ZERO_UUID}`, repA).expect(404);
    });

    it('rejects a companyId / contactId that does not exist', async () => {
      const r1 = await post('/api/leads', repA, { name: 'x', companyId: ZERO_UUID }).expect(400);
      expect(r1.body.message).toMatch(/company/i);
      await post('/api/leads', repA, { name: 'x', contactId: ZERO_UUID }).expect(400);
    });

    it('links an existing company and returns it in list rows', async () => {
      const company = (await post('/api/companies', repA, { name: 'Acme' })).body;
      await post('/api/leads', repA, { name: 'Linked', companyId: company.id }).expect(201);
      const list = await get('/api/leads', repA);
      expect(list.body.data[0].company).toEqual({ id: company.id, name: 'Acme' });
    });
  });

  describe('Companies', () => {
    it('create + detail with related contacts, leads and deals (rep-scoped)', async () => {
      const company = (await post('/api/companies', repA, { name: 'Acme', website: 'https://acme.com', industry: 'Software' }).expect(201)).body;
      expect(company.createdById).toBe(repA.id);
      await post('/api/contacts', repA, { firstName: 'Jane', lastName: 'Doe', companyId: company.id }).expect(201);
      const leadA = (await post('/api/leads', repA, { name: 'A lead', companyId: company.id })).body;
      await post('/api/leads', repB, { name: 'B lead', companyId: company.id });
      await prisma.deal.create({ data: { title: 'A deal', value: 100, leadId: leadA.id, ownerId: repA.id, companyId: company.id } });

      const asA = (await get(`/api/companies/${company.id}`, repA).expect(200)).body;
      expect(asA.contacts).toHaveLength(1);
      expect(asA.leads.map((l: any) => l.name)).toEqual(['A lead']);
      expect(asA.deals[0]).toMatchObject({ title: 'A deal', value: 100 });
      expect(asA.canEdit).toBe(true);

      const asB = (await get(`/api/companies/${company.id}`, repB).expect(200)).body;
      expect(asB.leads.map((l: any) => l.name)).toEqual(['B lead']);
      expect(asB.deals).toHaveLength(0);
      expect(asB.canEdit).toBe(false);

      const asAdmin = (await get(`/api/companies/${company.id}`, admin).expect(200)).body;
      expect(asAdmin.leads).toHaveLength(2);
    });

    it('search matches website and industry', async () => {
      await post('/api/companies', repA, { name: 'Zeta Ltd', website: 'https://zeta-labs.io', industry: 'Biotech' });
      await post('/api/companies', repA, { name: 'Other' });
      expect((await get('/api/companies?search=ZETA-LABS', repA)).body.data.map((c: any) => c.name)).toEqual(['Zeta Ltd']);
      expect((await get('/api/companies?search=biotech', repA)).body.data.map((c: any) => c.name)).toEqual(['Zeta Ltd']);
    });

    it('list: shared directory, search, pagination, archive hides', async () => {
      await post('/api/companies', repA, { name: 'Zeta Ltd' });
      const b = (await post('/api/companies', repB, { name: 'Alpha Inc' })).body;
      const list = await get('/api/companies', repA).expect(200);
      expect(list.body.data.map((c: any) => c.name)).toEqual(['Alpha Inc', 'Zeta Ltd']);
      expect((await get('/api/companies?search=zet', repA)).body.meta.total).toBe(1);
      expect((await get('/api/companies?pageSize=1', repA)).body.meta).toMatchObject({ total: 2, totalPages: 2 });
      await post(`/api/companies/${b.id}/archive`, repB, {}).expect(200);
      expect((await get('/api/companies', repA)).body.meta.total).toBe(1);
      expect((await get('/api/companies?includeArchived=true', repA)).body.meta.total).toBe(2);
    });

    it("rep editing/archiving someone else's company -> 403; admin may", async () => {
      const company = (await post('/api/companies', repA, { name: 'Acme' })).body;
      await patch(`/api/companies/${company.id}`, repB, { name: 'Hijack' }).expect(403);
      await post(`/api/companies/${company.id}/archive`, repB, {}).expect(403);
      await patch(`/api/companies/${company.id}`, repA, { industry: 'Retail' }).expect(200);
      const res = await patch(`/api/companies/${company.id}`, admin, { name: 'Acme 2' }).expect(200);
      expect(res.body.name).toBe('Acme 2');
    });

    it('validates website and name; 404 / 400 for bad ids', async () => {
      await post('/api/companies', repA, { name: 'X', website: 'not a url' }).expect(400);
      await post('/api/companies', repA, { website: 'https://x.co' }).expect(400);
      await get(`/api/companies/${ZERO_UUID}`, repA).expect(404);
      await get('/api/companies/abc', repA).expect(400);
    });
  });

  describe('Contacts', () => {
    it('create + detail with company, leads and deals; search + company filter', async () => {
      const company = (await post('/api/companies', repA, { name: 'Acme' })).body;
      const contact = (await post('/api/contacts', repA, { firstName: 'Jane', lastName: 'Doe', email: 'JANE@Acme.com', companyId: company.id }).expect(201)).body;
      expect(contact.email).toBe('jane@acme.com');
      await post('/api/contacts', repB, { firstName: 'Bob', lastName: 'Stone' });
      const lead = (await post('/api/leads', repA, { name: 'L', contactId: contact.id })).body;
      await prisma.deal.create({ data: { title: 'D', value: 5, leadId: lead.id, ownerId: repA.id, contactId: contact.id } });

      const detail = (await get(`/api/contacts/${contact.id}`, repA).expect(200)).body;
      expect(detail.company.name).toBe('Acme');
      expect(detail.leads).toHaveLength(1);
      expect(detail.deals[0].title).toBe('D');
      const asB = (await get(`/api/contacts/${contact.id}`, repB).expect(200)).body;
      expect(asB.leads).toHaveLength(0);
      expect(asB.deals).toHaveLength(0);

      expect((await get('/api/contacts?search=stone', repA)).body.meta.total).toBe(1);
      expect((await get('/api/contacts?search=jane@acme', repA)).body.meta.total).toBe(1);
      expect((await get(`/api/contacts?companyId=${company.id}`, repA)).body.data.map((c: any) => c.lastName)).toEqual(['Doe']);
    });

    it('search matches full name, phone and company name', async () => {
      const company = (await post('/api/companies', repA, { name: 'Globex Corp' })).body;
      await post('/api/contacts', repA, { firstName: 'Olivia', lastName: 'Evans', phone: '+1 555 0100', companyId: company.id });
      await post('/api/contacts', repA, { firstName: 'Evan', lastName: 'Olivier' });
      const names = async (q: string) => (await get(`/api/contacts?search=${encodeURIComponent(q)}`, repA)).body.data.map((c: any) => `${c.firstName} ${c.lastName}`);
      expect(await names('Olivia Evans')).toEqual(['Olivia Evans']);
      expect(await names('evans olivia')).toEqual(['Olivia Evans']); // word order does not matter
      expect(await names('555 0100')).toEqual(['Olivia Evans']);
      expect(await names('globex')).toEqual(['Olivia Evans']);
      expect(await names('olivi')).toHaveLength(2);
    });

    it('contact with a nonexistent companyId is rejected', async () => {
      const res = await post('/api/contacts', repA, { firstName: 'A', lastName: 'B', companyId: ZERO_UUID }).expect(400);
      expect(res.body.message).toMatch(/company/i);
      const c = (await post('/api/contacts', repA, { firstName: 'A', lastName: 'B' })).body;
      await patch(`/api/contacts/${c.id}`, repA, { companyId: ZERO_UUID }).expect(400);
    });

    it('requires first and last name, valid email', async () => {
      const res = await post('/api/contacts', repA, { firstName: 'A', email: 'bad' }).expect(400);
      expect(res.body.message).toEqual(expect.arrayContaining([expect.stringMatching(/lastName/), expect.stringMatching(/email/)]));
    });

    it("rep cannot edit or archive someone else's contact (403); creator can archive", async () => {
      const c = (await post('/api/contacts', repA, { firstName: 'A', lastName: 'B' })).body;
      await patch(`/api/contacts/${c.id}`, repB, { firstName: 'Z' }).expect(403);
      await post(`/api/contacts/${c.id}/archive`, repB, {}).expect(403);
      await post(`/api/contacts/${c.id}/archive`, repA, {}).expect(200);
      expect((await get('/api/contacts', repA)).body.meta.total).toBe(0);
      await post(`/api/contacts/${c.id}/restore`, admin, {}).expect(200);
      expect((await get('/api/contacts', repA)).body.meta.total).toBe(1);
    });
  });
});
