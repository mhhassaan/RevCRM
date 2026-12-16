import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AutomationService } from '../src/automation/automation.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { configureApp } from '../src/setup';

const PASSWORD = 'Password123!';
const ZERO_UUID = '00000000-0000-4000-8000-000000000000';
const DAY = 86_400_000;
const inDays = (d: number) => new Date(Date.now() + d * DAY).toISOString();

type Who = { id: string; cookie: string };

describe('Deals, Tasks, Activities (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  let admin: Who;
  let repA: Who;
  let repB: Who;
  let leadA: { id: string }; // owned by repA
  let leadB: { id: string }; // owned by repB

  async function makeUser(email: string, role: Role = Role.SALES_REP): Promise<Who> {
    const u = await prisma.user.create({
      data: { email, name: email.split('@')[0], role, passwordHash: bcrypt.hashSync(PASSWORD, 4) },
    });
    const res = await http().post('/api/auth/login').send({ email, password: PASSWORD });
    return { id: u.id, cookie: (res.headers['set-cookie'] as unknown as string[])[0].split(';')[0] };
  }

  async function wipe() {
    await prisma.notification.deleteMany();
    await prisma.activity.deleteMany();
    await prisma.task.deleteMany();
    await prisma.dealStageHistory.deleteMany();
    await prisma.deal.deleteMany();
    await prisma.leadStatusHistory.deleteMany();
    await prisma.lead.deleteMany();
    await prisma.contact.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    await wipe(); // leave an empty DB for the other spec files
    await app.close();
  });

  beforeEach(async () => {
    await wipe();
    admin = await makeUser('admin@test.local', Role.ADMIN);
    repA = await makeUser('repa@test.local');
    repB = await makeUser('repb@test.local');
    leadA = await prisma.lead.create({ data: { name: 'Lead A', ownerId: repA.id } });
    leadB = await prisma.lead.create({ data: { name: 'Lead B', ownerId: repB.id } });
  });

  const post = (path: string, who: Who, body: object = {}) => http().post(path).set('Cookie', who.cookie).send(body);
  const patch = (path: string, who: Who, body: object) => http().patch(path).set('Cookie', who.cookie).send(body);
  const get = (path: string, who: Who) => http().get(path).set('Cookie', who.cookie);
  const newDeal = async (who: Who, leadId: string, extra: object = {}) =>
    (await post('/api/deals', who, { title: 'Big deal', value: 1000, leadId, ...extra }).expect(201)).body;

  describe('Deals', () => {
    it('creates a deal, writes the initial history row, and defaults company/contact from the lead', async () => {
      const company = await prisma.company.create({ data: { name: 'Acme', createdById: admin.id } });
      await prisma.lead.update({ where: { id: leadA.id }, data: { companyId: company.id } });

      const deal = await newDeal(repA, leadA.id, { value: 1234.5 });
      expect(deal).toMatchObject({ stage: 'NEW_OPPORTUNITY', value: 1234.5, ownerId: repA.id, companyId: company.id, closedAt: null });
      expect(deal.lead).toEqual({ id: leadA.id, name: 'Lead A' });

      const history = await prisma.dealStageHistory.findMany({ where: { dealId: deal.id } });
      expect(history).toHaveLength(1);
      expect(history[0]).toMatchObject({ fromStage: null, toStage: 'NEW_OPPORTUNITY', changedById: repA.id });
    });

    it('sets closedAt when a deal is created already WON', async () => {
      const deal = await newDeal(repA, leadA.id, { stage: 'WON' });
      expect(deal.closedAt).not.toBeNull();
    });

    it('validates the payload: negative value, 3 decimals, missing lead, unknown field, stage in PATCH', async () => {
      await post('/api/deals', repA, { title: 'x', value: -1, leadId: leadA.id }).expect(400);
      await post('/api/deals', repA, { title: 'x', value: 1.234, leadId: leadA.id }).expect(400);
      await post('/api/deals', repA, { title: 'x', value: 1 }).expect(400);
      await post('/api/deals', repA, { title: 'x', value: 1, leadId: leadA.id, bogus: 1 }).expect(400);
      const deal = await newDeal(repA, leadA.id);
      await patch(`/api/deals/${deal.id}`, repA, { stage: 'WON' }).expect(400); // must use /stage
      await patch(`/api/deals/${deal.id}`, repA, { value: -5 }).expect(400);
    });

    it('rejects a nonexistent lead (404) and another rep\'s lead (404), writing nothing', async () => {
      await post('/api/deals', repA, { title: 'x', value: 1, leadId: ZERO_UUID }).expect(404);
      await post('/api/deals', repA, { title: 'x', value: 1, leadId: leadB.id }).expect(404);
      expect(await prisma.deal.count()).toBe(0);
    });

    it('rejects a nonexistent company / contact with 400', async () => {
      await post('/api/deals', repA, { title: 'x', value: 1, leadId: leadA.id, companyId: ZERO_UUID }).expect(400);
      await post('/api/deals', repA, { title: 'x', value: 1, leadId: leadA.id, contactId: ZERO_UUID }).expect(400);
    });

    it('owner rules: rep cannot set another owner (403); admin can, but only an active user', async () => {
      await post('/api/deals', repA, { title: 'x', value: 1, leadId: leadA.id, ownerId: repB.id }).expect(403);
      await post('/api/deals', repA, { title: 'x', value: 1, leadId: leadA.id, ownerId: repA.id }).expect(201);

      const asAdmin = await newDeal(admin, leadA.id, { ownerId: repB.id });
      expect(asAdmin.ownerId).toBe(repB.id);
      // admin without ownerId: defaults to the lead's owner
      expect((await newDeal(admin, leadB.id)).ownerId).toBe(repB.id);

      const gone = await prisma.user.create({ data: { email: 'x@test.local', name: 'x', passwordHash: 'x', isActive: false } });
      await post('/api/deals', admin, { title: 'x', value: 1, leadId: leadA.id, ownerId: gone.id }).expect(400);

      // only an admin can reassign an existing deal
      await patch(`/api/deals/${asAdmin.id}`, admin, { ownerId: repA.id }).expect(200);
      await patch(`/api/deals/${asAdmin.id}`, repA, { ownerId: repB.id }).expect(403);
    });

    it('stage change writes history + closedAt, reopening clears it, same stage is a no-op', async () => {
      const deal = await newDeal(repA, leadA.id);

      const won = await patch(`/api/deals/${deal.id}/stage`, repA, { stage: 'WON' }).expect(200);
      expect(won.body.stage).toBe('WON');
      expect(won.body.closedAt).not.toBeNull();

      const same = await patch(`/api/deals/${deal.id}/stage`, repA, { stage: 'WON' }).expect(200);
      expect(same.body.stage).toBe('WON');
      expect(same.body.closedAt).toBe(won.body.closedAt); // unchanged

      const reopened = await patch(`/api/deals/${deal.id}/stage`, repA, { stage: 'PROPOSAL' }).expect(200);
      expect(reopened.body.closedAt).toBeNull();

      const detail = (await get(`/api/deals/${deal.id}`, repA).expect(200)).body;
      // newest first, with who changed it; creation + 2 changes (the same-stage request wrote nothing)
      expect(detail.history.map((h: any) => [h.fromStage, h.toStage])).toEqual([
        ['WON', 'PROPOSAL'], ['NEW_OPPORTUNITY', 'WON'], [null, 'NEW_OPPORTUNITY'],
      ]);
      expect(detail.history[0].changedBy).toEqual({ id: repA.id, name: 'repa' });
    });

    it('stage change with a note also creates an activity on the deal', async () => {
      const deal = await newDeal(repA, leadA.id);
      await patch(`/api/deals/${deal.id}/stage`, repA, { stage: 'IN_DISCUSSION', note: 'Customer replied' }).expect(200);
      const detail = (await get(`/api/deals/${deal.id}`, repA).expect(200)).body;
      expect(detail.activities).toHaveLength(1);
      expect(detail.activities[0].body).toBe('Stage changed from New opportunity to In discussion: Customer replied'); // labels, not enum names
      expect(detail.activities[0].author.id).toBe(repA.id);
    });

    it('is transactional: an invalid payload or a failed write leaves stage and history untouched', async () => {
      const deal = await newDeal(repA, leadA.id);
      // invalid note (too long) is rejected before anything is written
      await patch(`/api/deals/${deal.id}/stage`, repA, { stage: 'WON', note: 'x'.repeat(5001) }).expect(400);
      await patch(`/api/deals/${deal.id}/stage`, repA, { stage: 'NOPE' }).expect(400);
      let row = await prisma.deal.findUniqueOrThrow({ where: { id: deal.id } });
      expect(row.stage).toBe('NEW_OPPORTUNITY');
      expect(row.closedAt).toBeNull();

      // Force a failure INSIDE the transaction: the automation step throws AFTER the deal update and history insert ran.
      const spy = jest.spyOn(app.get(AutomationService), 'onDealStageChanged').mockRejectedValueOnce(new Error('boom'));
      await patch(`/api/deals/${deal.id}/stage`, repA, { stage: 'WON', note: 'fine' }).expect(500);
      spy.mockRestore();
      row = await prisma.deal.findUniqueOrThrow({ where: { id: deal.id } });
      expect(row.stage).toBe('NEW_OPPORTUNITY'); // deal update + history insert were rolled back
      expect(row.closedAt).toBeNull();
      expect(await prisma.dealStageHistory.count({ where: { dealId: deal.id } })).toBe(1);
    });

    it('history count equals the number of changes', async () => {
      const deal = await newDeal(repA, leadA.id);
      for (const stage of ['IN_DISCUSSION', 'PROPOSAL', 'NEGOTIATION', 'LOST']) {
        await patch(`/api/deals/${deal.id}/stage`, repA, { stage }).expect(200);
      }
      expect(await prisma.dealStageHistory.count({ where: { dealId: deal.id } })).toBe(5);
    });

    it('rep B cannot see, change, move or archive rep A\'s deal (404) and does not see it in the list', async () => {
      const deal = await newDeal(repA, leadA.id);
      await get(`/api/deals/${deal.id}`, repB).expect(404);
      await patch(`/api/deals/${deal.id}`, repB, { title: 'hacked' }).expect(404);
      await patch(`/api/deals/${deal.id}/stage`, repB, { stage: 'WON' }).expect(404);
      await post(`/api/deals/${deal.id}/archive`, repB).expect(404);
      expect((await get('/api/deals', repB).expect(200)).body.data).toHaveLength(0);
      expect((await get('/api/deals', repA).expect(200)).body.data).toHaveLength(1);
      expect((await get('/api/deals', admin).expect(200)).body.data).toHaveLength(1);
      await get('/api/deals/not-a-uuid', repA).expect(400);
    });

    it('lists with search, stage/lead filters, sort, archive and pagination; value is a number', async () => {
      await newDeal(repA, leadA.id, { title: 'Alpha platform', value: 300 });
      await newDeal(repA, leadA.id, { title: 'Beta support', value: 100, stage: 'PROPOSAL' });
      const gamma = await newDeal(repA, leadA.id, { title: 'Gamma pilot', value: 200 });
      await newDeal(repB, leadB.id, { title: 'Other rep deal' });

      const all = (await get('/api/deals?sortBy=value&sortOrder=asc', repA).expect(200)).body;
      expect(all.data.map((d: any) => d.value)).toEqual([100, 200, 300]);
      expect(all.meta).toMatchObject({ total: 3, page: 1 });
      expect(all.data[0]).toMatchObject({ lead: { name: 'Lead A' }, owner: { name: 'repa' } });

      expect((await get('/api/deals?search=beta', repA)).body.data).toHaveLength(1);
      expect((await get('/api/deals?stage=PROPOSAL', repA)).body.data).toHaveLength(1);
      expect((await get(`/api/deals?leadId=${leadA.id}`, repA)).body.data).toHaveLength(3);
      expect((await get('/api/deals?pageSize=2&page=2', repA)).body.data).toHaveLength(1);
      await get('/api/deals?sortBy=ownerId', repA).expect(400); // not whitelisted
      // owner filter: admin only, ignored for reps
      expect((await get(`/api/deals?ownerId=${repB.id}`, admin)).body.data).toHaveLength(1);
      expect((await get(`/api/deals?ownerId=${repB.id}`, repA)).body.data).toHaveLength(3);

      await post(`/api/deals/${gamma.id}/archive`, repA).expect(200);
      expect((await get('/api/deals', repA)).body.data).toHaveLength(2);
      expect((await get('/api/deals?includeArchived=true', repA)).body.data).toHaveLength(3);
      const restored = await post(`/api/deals/${gamma.id}/restore`, repA).expect(200);
      expect(restored.body.archivedAt).toBeNull();
    });

    it('detail includes contact, history, activities (with author) and tasks (with assignee)', async () => {
      const deal = await newDeal(repA, leadA.id);
      await post('/api/activities', repA, { body: 'Called', type: 'CALL', dealId: deal.id }).expect(201);
      await post('/api/tasks', repA, { title: 'Follow up', dueDate: inDays(2), dealId: deal.id }).expect(201);
      const detail = (await get(`/api/deals/${deal.id}`, repA).expect(200)).body;
      expect(detail.activities[0]).toMatchObject({ type: 'CALL', author: { name: 'repa' } });
      expect(detail.tasks[0]).toMatchObject({ title: 'Follow up', assignee: { name: 'repa' } });
      expect(detail).toHaveProperty('contact');
      expect(typeof detail.value).toBe('number');
    });
  });

  describe('Tasks', () => {
    it('creates a task, assigns it to the rep, and marks it complete / reopens it', async () => {
      const created = (await post('/api/tasks', repA, { title: ' Call back ', dueDate: inDays(1), leadId: leadA.id }).expect(201)).body;
      expect(created).toMatchObject({ title: 'Call back', status: 'PENDING', assigneeId: repA.id, isOverdue: false, lead: { name: 'Lead A' } });

      const done = (await patch(`/api/tasks/${created.id}`, repA, { status: 'COMPLETED' }).expect(200)).body;
      expect(done.status).toBe('COMPLETED');
      expect(done.completedAt).not.toBeNull();

      const reopened = (await patch(`/api/tasks/${created.id}`, repA, { status: 'PENDING' }).expect(200)).body;
      expect(reopened.completedAt).toBeNull();
    });

    it('requires a link (400) and valid input', async () => {
      const res = await post('/api/tasks', repA, { title: 'No link', dueDate: inDays(1) }).expect(400);
      expect(res.body.message).toMatch(/linked to a lead, a deal or a contact/);
      await post('/api/tasks', repA, { title: 'x', dueDate: 'tomorrow', leadId: leadA.id }).expect(400);
      await post('/api/tasks', repA, { dueDate: inDays(1), leadId: leadA.id }).expect(400);
      await post('/api/tasks', repA, { title: 'x', dueDate: inDays(1), contactId: ZERO_UUID }).expect(400);
    });

    it('cannot link to another rep\'s lead or deal (404); a contact link works', async () => {
      const dealB = await newDeal(repB, leadB.id);
      await post('/api/tasks', repA, { title: 'x', dueDate: inDays(1), leadId: leadB.id }).expect(404);
      await post('/api/tasks', repA, { title: 'x', dueDate: inDays(1), dealId: dealB.id }).expect(404);
      const contact = await prisma.contact.create({ data: { firstName: 'Ann', lastName: 'Lee', createdById: admin.id } });
      const t = (await post('/api/tasks', repA, { title: 'x', dueDate: inDays(1), contactId: contact.id }).expect(201)).body;
      expect(t.contact).toEqual({ id: contact.id, name: 'Ann Lee' });
    });

    it('assignee rules: rep forced to self (403 otherwise); admin can assign an active user', async () => {
      await post('/api/tasks', repA, { title: 'x', dueDate: inDays(1), leadId: leadA.id, assigneeId: repB.id }).expect(403);
      const t = (await post('/api/tasks', admin, { title: 'x', dueDate: inDays(1), leadId: leadA.id, assigneeId: repA.id }).expect(201)).body;
      expect(t.assigneeId).toBe(repA.id);
      await patch(`/api/tasks/${t.id}`, repA, { assigneeId: repB.id }).expect(403);
      await patch(`/api/tasks/${t.id}`, admin, { assigneeId: repB.id }).expect(200);
    });

    it('upcoming / overdue / all views and isOverdue', async () => {
      const mk = (title: string, due: string, status = 'PENDING', assigneeId = repA.id) =>
        prisma.task.create({ data: { title, dueDate: due, status: status as any, assigneeId, leadId: leadA.id } });
      await mk('late', inDays(-2));
      await mk('later', inDays(5));
      await mk('soon', inDays(1));
      await mk('done-late', inDays(-3), 'COMPLETED');
      await mk('cancelled-late', inDays(-4), 'CANCELLED');
      await mk('someone-elses-late', inDays(-1), 'PENDING', repB.id);

      const titles = async (q: string, who = repA) => (await get(`/api/tasks${q}`, who).expect(200)).body.data.map((t: any) => t.title);
      expect(await titles('?view=upcoming')).toEqual(['soon', 'later']); // soonest first
      expect(await titles('?view=overdue')).toEqual(['late']);
      expect(await titles('?view=all')).toEqual(['cancelled-late', 'done-late', 'late', 'soon', 'later']);
      expect(await titles('?status=COMPLETED')).toEqual(['done-late']);
      expect(await titles('?view=all&sortOrder=desc')).toEqual(['later', 'soon', 'late', 'done-late', 'cancelled-late']);

      const rows = (await get('/api/tasks?view=all', repA)).body.data;
      expect(Object.fromEntries(rows.map((t: any) => [t.title, t.isOverdue]))).toMatchObject({
        late: true, soon: false, 'done-late': false, 'cancelled-late': false,
      });
      await get('/api/tasks?view=bogus', repA).expect(400);
    });

    it('rep sees only own tasks and gets 404 touching others\'; admin sees all and can filter by assignee', async () => {
      const a = await prisma.task.create({ data: { title: 'A task', dueDate: inDays(1), assigneeId: repA.id, leadId: leadA.id } });
      await prisma.task.create({ data: { title: 'B task', dueDate: inDays(1), assigneeId: repB.id, leadId: leadB.id } });

      expect((await get('/api/tasks', repB)).body.data.map((t: any) => t.title)).toEqual(['B task']);
      await patch(`/api/tasks/${a.id}`, repB, { status: 'COMPLETED' }).expect(404);
      expect((await get('/api/tasks', admin)).body.meta.total).toBe(2);
      expect((await get(`/api/tasks?assigneeId=${repA.id}`, admin)).body.data.map((t: any) => t.title)).toEqual(['A task']);
      // a rep cannot widen the scope with assigneeId
      expect((await get(`/api/tasks?assigneeId=${repA.id}`, repB)).body.data.map((t: any) => t.title)).toEqual(['B task']);
      expect((await get(`/api/tasks?leadId=${leadA.id}`, admin)).body.data).toHaveLength(1);
    });
  });

  describe('Activities', () => {
    it('creates activities on a lead and on a deal and lists them newest first with authors', async () => {
      const deal = await newDeal(repA, leadA.id);
      const note = (await post('/api/activities', repA, { body: '  First note ', leadId: leadA.id }).expect(201)).body;
      expect(note).toMatchObject({ type: 'NOTE', body: 'First note', leadId: leadA.id, author: { name: 'repa' } });
      await post('/api/activities', repA, { body: 'Second', type: 'MEETING', leadId: leadA.id }).expect(201);
      await post('/api/activities', repA, { body: 'On deal', dealId: deal.id }).expect(201);

      const list = (await get(`/api/activities?leadId=${leadA.id}`, repA).expect(200)).body;
      expect(list.data.map((a: any) => a.body)).toEqual(['Second', 'First note']);
      expect(list.meta.total).toBe(2);
      expect((await get(`/api/activities?dealId=${deal.id}`, repA)).body.data).toHaveLength(1);
      // the lead detail shows the lead's notes with author
      const detail = (await get(`/api/leads/${leadA.id}`, repA)).body;
      expect(detail.activities).toHaveLength(2);
    });

    it('validates parent and body', async () => {
      await post('/api/activities', repA, { body: 'x' }).expect(400); // no parent
      const deal = await newDeal(repA, leadA.id);
      await post('/api/activities', repA, { body: 'x', leadId: leadA.id, dealId: deal.id }).expect(400); // two parents
      await post('/api/activities', repA, { body: '', leadId: leadA.id }).expect(400);
      await post('/api/activities', repA, { body: 'x'.repeat(5001), leadId: leadA.id }).expect(400);
      await post('/api/activities', repA, { body: 'x', type: 'SMS', leadId: leadA.id }).expect(400);
      await get('/api/activities', repA).expect(400);
      await post('/api/activities', repA, { body: 'x', leadId: ZERO_UUID }).expect(404);
    });

    it('cross-rep access is 404 for create and list; admin can access anything', async () => {
      const dealB = await newDeal(repB, leadB.id);
      await post('/api/activities', repA, { body: 'sneaky', leadId: leadB.id }).expect(404);
      await post('/api/activities', repA, { body: 'sneaky', dealId: dealB.id }).expect(404);
      await get(`/api/activities?leadId=${leadB.id}`, repA).expect(404);
      await get(`/api/activities?dealId=${dealB.id}`, repA).expect(404);
      expect(await prisma.activity.count()).toBe(0);
      await post('/api/activities', admin, { body: 'ok', leadId: leadB.id }).expect(201);
      expect((await get(`/api/activities?leadId=${leadB.id}`, repB)).body.data).toHaveLength(1);
    });

    it('recent feed: rep sees only activities on own leads/deals, admin sees all, archived parents hidden', async () => {
      const dealA = await newDeal(repA, leadA.id);
      const dealB = await newDeal(repB, leadB.id);
      await post('/api/activities', repA, { body: 'A lead note', leadId: leadA.id }).expect(201);
      await post('/api/activities', repA, { body: 'A deal note', dealId: dealA.id }).expect(201);
      await post('/api/activities', repB, { body: 'B lead note', leadId: leadB.id }).expect(201);
      await post('/api/activities', repB, { body: 'B deal note', dealId: dealB.id }).expect(201);

      const mine = (await get('/api/activities/recent', repA).expect(200)).body;
      expect(mine.map((a: any) => a.body)).toEqual(['A deal note', 'A lead note']);
      expect(mine[0]).toMatchObject({ deal: { id: dealA.id, title: 'Big deal' }, author: { name: 'repa' } });
      expect(mine[1]).toMatchObject({ lead: { id: leadA.id, name: 'Lead A' } });

      const all = (await get('/api/activities/recent?limit=3', admin).expect(200)).body;
      expect(all).toHaveLength(3);
      expect(all[0].body).toBe('B deal note');

      await prisma.lead.update({ where: { id: leadB.id }, data: { archivedAt: new Date() } });
      expect((await get('/api/activities/recent', repB)).body.map((a: any) => a.body)).toEqual(['B deal note']);

      await get('/api/activities/recent?limit=0', repA).expect(400);
      await get('/api/activities/recent?limit=51', repA).expect(400);
      await http().get('/api/activities/recent').expect(401);
    });
  });

  it('requires authentication on all new endpoints', async () => {
    await http().get('/api/deals').expect(401);
    await http().get('/api/tasks').expect(401);
    await http().get('/api/activities').expect(401);
  });
});
