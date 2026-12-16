import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AutomationService } from '../src/automation/automation.service';
import { disableAutomationRules, resetAutomationRules } from './automation-rules.util';
import { PrismaService } from '../src/prisma/prisma.service';
import { configureApp } from '../src/setup';

const PASSWORD = 'Password123!';
const ZERO_UUID = '00000000-0000-4000-8000-000000000000';
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

type Who = { id: string; cookie: string };

describe('Notifications (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  let admin: Who;
  let repA: Who;
  let repB: Who;

  async function makeUser(email: string, role: Role = Role.SALES_REP): Promise<Who> {
    const u = await prisma.user.create({
      data: { email, name: email.split('@')[0], role, passwordHash: bcrypt.hashSync(PASSWORD, 4) },
    });
    const res = await http().post('/api/auth/login').send({ email, password: PASSWORD });
    return { id: u.id, cookie: (res.headers['set-cookie'] as unknown as string[])[0].split(';')[0] };
  }

  async function wipe() {
    await prisma.notification.deleteMany();
    await prisma.automationRun.deleteMany();
    await prisma.activity.deleteMany();
    await prisma.task.deleteMany();
    await prisma.dealStageHistory.deleteMany();
    await prisma.deal.deleteMany();
    await prisma.leadStatusHistory.deleteMany();
    await prisma.lead.deleteMany();
    await prisma.user.deleteMany();
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    // These tests are about notifications; only the Qualified rule is under test, so the other
    // rules (which would add their own tasks and notifications) are off for this spec
    await disableAutomationRules(prisma, ['LEAD_CREATED_FIRST_CONTACT', 'DEAL_PROPOSAL_FOLLOW_UP', 'DEAL_WON_KICKOFF']);
  });

  afterAll(async () => {
    await resetAutomationRules(prisma);
    await wipe();
    await app.close();
  });

  beforeEach(async () => {
    await wipe();
    admin = await makeUser('admin@test.local', Role.ADMIN);
    repA = await makeUser('repa@test.local');
    repB = await makeUser('repb@test.local');
  });

  const post = (path: string, who: Who, body: object = {}) => http().post(path).set('Cookie', who.cookie).send(body);
  const patch = (path: string, who: Who, body: object = {}) => http().patch(path).set('Cookie', who.cookie).send(body);
  const get = (path: string, who: Who) => http().get(path).set('Cookie', who.cookie);
  const notesOf = (who: Who) => prisma.notification.findMany({ where: { userId: who.id }, orderBy: { createdAt: 'asc' } });
  const total = () => prisma.notification.count();

  describe('events', () => {
    it('lead created by an admin for a rep notifies the rep; own lead notifies nobody', async () => {
      const res = await post('/api/leads', admin, { name: 'Jane', ownerId: repA.id }).expect(201);
      const notes = await notesOf(repA);
      expect(notes).toHaveLength(1);
      expect(notes[0]).toMatchObject({ type: 'LEAD_ASSIGNED', leadId: res.body.id, actorId: admin.id, readAt: null });
      expect(notes[0].title).toContain('Jane');

      await post('/api/leads', repA, { name: 'Mine' }).expect(201); // rep creates for self
      await post('/api/leads', admin, { name: 'Admin own', ownerId: admin.id }).expect(201);
      expect(await total()).toBe(1);
    });

    it('lead reassigned notifies the new owner once; unrelated edits and self-reassign do not', async () => {
      const lead = (await post('/api/leads', repA, { name: 'Jane' }).expect(201)).body;
      await patch(`/api/leads/${lead.id}`, admin, { notes: 'edit' }).expect(200);
      expect(await total()).toBe(0);

      await patch(`/api/leads/${lead.id}`, admin, { ownerId: repB.id }).expect(200);
      expect(await notesOf(repB)).toHaveLength(1);
      expect(await notesOf(repA)).toHaveLength(0);
      expect(await notesOf(admin)).toHaveLength(0);

      await patch(`/api/leads/${lead.id}`, admin, { ownerId: admin.id }).expect(200); // admin takes it: actor is not notified
      expect(await total()).toBe(1);
    });

    it('task created or reassigned for someone else notifies the assignee, never the actor', async () => {
      const lead = await prisma.lead.create({ data: { name: 'L', ownerId: repA.id } });
      const t = (await post('/api/tasks', admin, { title: 'Call', dueDate: inDays(1), leadId: lead.id, assigneeId: repA.id }).expect(201)).body;
      let notes = await notesOf(repA);
      expect(notes).toHaveLength(1);
      expect(notes[0]).toMatchObject({ type: 'TASK_ASSIGNED', taskId: t.id, actorId: admin.id });

      await post('/api/tasks', repA, { title: 'Self', dueDate: inDays(1), leadId: lead.id }).expect(201);
      await patch(`/api/tasks/${t.id}`, repA, { status: 'COMPLETED' }).expect(200); // edit, not reassignment
      expect(await total()).toBe(1);

      await patch(`/api/tasks/${t.id}`, admin, { assigneeId: repB.id }).expect(200);
      notes = await notesOf(repB);
      expect(notes).toHaveLength(1);
      expect(notes[0].taskId).toBe(t.id);
      expect(await notesOf(admin)).toHaveLength(0);
      expect(await total()).toBe(2);
    });

    it('deal stage changed by an admin notifies the owner with from/to; the owner moving it does not', async () => {
      const lead = await prisma.lead.create({ data: { name: 'L', ownerId: repA.id } });
      const deal = (await post('/api/deals', repA, { title: 'Big deal', value: 1000, leadId: lead.id }).expect(201)).body;
      expect(await total()).toBe(0); // creation is not a stage change

      await patch(`/api/deals/${deal.id}/stage`, repA, { stage: 'PROPOSAL' }).expect(200);
      expect(await total()).toBe(0);

      await patch(`/api/deals/${deal.id}/stage`, admin, { stage: 'WON' }).expect(200);
      const notes = await notesOf(repA);
      expect(notes).toHaveLength(1);
      expect(notes[0]).toMatchObject({ type: 'DEAL_STAGE_CHANGED', dealId: deal.id, actorId: admin.id });
      expect(notes[0].title).toBe('Big deal moved from Proposal to Won');
      expect(await notesOf(admin)).toHaveLength(0);
    });

    it('Qualified automation: one notification for the assignee, none when they qualified it, none on replay', async () => {
      const lead = (await post('/api/leads', repA, { name: 'Jane' }).expect(201)).body;
      await patch(`/api/leads/${lead.id}`, repA, { status: 'QUALIFIED' }).expect(200); // actor == assignee
      expect(await total()).toBe(0);

      const lead2 = (await post('/api/leads', repA, { name: 'Jane 2' }).expect(201)).body;
      await patch(`/api/leads/${lead2.id}`, admin, { status: 'QUALIFIED' }).expect(200);
      let notes = await notesOf(repA);
      expect(notes).toHaveLength(1);
      expect(notes[0]).toMatchObject({ type: 'AUTOMATION_TASK_CREATED', leadId: lead2.id, actorId: admin.id });
      const task = await prisma.task.findFirstOrThrow({ where: { leadId: lead2.id, source: 'AUTOMATION' } });
      expect(notes[0].taskId).toBe(task.id);

      // Move away and back, and replay the event: still one
      await patch(`/api/leads/${lead2.id}`, admin, { status: 'CONTACTED' }).expect(200);
      await patch(`/api/leads/${lead2.id}`, admin, { status: 'QUALIFIED' }).expect(200);
      await app.get(AutomationService).processLeadQualified(lead2.id, admin.id);
      await app.get(AutomationService).processLeadQualified(lead2.id, admin.id);
      notes = await notesOf(repA);
      expect(notes).toHaveLength(1);
    });

    it('a failed change leaves no notification behind (same transaction)', async () => {
      await post('/api/leads', admin, { name: 'x', ownerId: ZERO_UUID }).expect(400);
      expect(await total()).toBe(0);
    });
  });

  describe('endpoints', () => {
    async function seed() {
      const lead = await prisma.lead.create({ data: { name: 'L', ownerId: repA.id } });
      const mk = (userId: string, title: string, minsAgo: number, readAt: Date | null = null) =>
        prisma.notification.create({
          data: { userId, type: 'LEAD_ASSIGNED', title, leadId: lead.id, actorId: admin.id, readAt, createdAt: new Date(Date.now() - minsAgo * 60_000) },
        });
      const n1 = await mk(repA.id, 'oldest', 30);
      const n2 = await mk(repA.id, 'middle', 20, new Date());
      const n3 = await mk(repA.id, 'newest', 10);
      const other = await mk(repB.id, 'for B', 5);
      return { n1, n2, n3, other };
    }

    it('lists only my notifications, newest first, with the actor, paginated', async () => {
      await seed();
      const res = await get('/api/notifications', repA).expect(200);
      expect(res.body.data.map((n: any) => n.title)).toEqual(['newest', 'middle', 'oldest']);
      expect(res.body.data[0].actor).toEqual({ id: admin.id, name: 'admin' });
      expect(res.body.meta).toMatchObject({ page: 1, total: 3 });

      const p2 = await get('/api/notifications?page=2&pageSize=2', repA).expect(200);
      expect(p2.body.data.map((n: any) => n.title)).toEqual(['oldest']);
      expect(p2.body.meta).toMatchObject({ total: 3, totalPages: 2 });
    });

    it('unreadOnly filters out read ones; bad query values are 400', async () => {
      await seed();
      const res = await get('/api/notifications?unreadOnly=true', repA).expect(200);
      expect(res.body.data.map((n: any) => n.title)).toEqual(['newest', 'oldest']);
      await get('/api/notifications?unreadOnly=maybe', repA).expect(400);
      await get('/api/notifications?pageSize=1000', repA).expect(400);
    });

    it('unread-count counts only mine', async () => {
      await seed();
      expect((await get('/api/notifications/unread-count', repA).expect(200)).body).toEqual({ count: 2 });
      expect((await get('/api/notifications/unread-count', repB).expect(200)).body).toEqual({ count: 1 });
      expect((await get('/api/notifications/unread-count', admin).expect(200)).body).toEqual({ count: 0 });
    });

    it('PATCH :id/read marks it read, keeps the first readAt, and drops the count', async () => {
      const { n3 } = await seed();
      const first = (await patch(`/api/notifications/${n3.id}/read`, repA).expect(200)).body;
      expect(first.readAt).toBeTruthy();
      const again = (await patch(`/api/notifications/${n3.id}/read`, repA).expect(200)).body;
      expect(again.readAt).toBe(first.readAt);
      expect((await get('/api/notifications/unread-count', repA)).body).toEqual({ count: 1 });
    });

    it('another user\'s notification, an unknown id and a bad id are 404 / 404 / 400; admin gets no special access', async () => {
      const { other } = await seed();
      await patch(`/api/notifications/${other.id}/read`, repA).expect(404);
      await patch(`/api/notifications/${other.id}/read`, admin).expect(404);
      await patch(`/api/notifications/${ZERO_UUID}/read`, repA).expect(404);
      await patch('/api/notifications/not-a-uuid/read', repA).expect(400);
      expect((await prisma.notification.findUniqueOrThrow({ where: { id: other.id } })).readAt).toBeNull();
    });

    it('POST read-all marks only my unread ones', async () => {
      await seed();
      expect((await post('/api/notifications/read-all', repA).expect(200)).body).toEqual({ updated: 2 });
      expect((await get('/api/notifications/unread-count', repA)).body).toEqual({ count: 0 });
      expect((await get('/api/notifications/unread-count', repB)).body).toEqual({ count: 1 });
    });

    it('requires sign-in (401)', async () => {
      await http().get('/api/notifications').expect(401);
      await http().get('/api/notifications/unread-count').expect(401);
      await http().patch(`/api/notifications/${ZERO_UUID}/read`).expect(401);
      await http().post('/api/notifications/read-all').expect(401);
    });

    it('an archived lead\'s notification still lists with its lead link', async () => {
      const { n3 } = await seed();
      await post(`/api/leads/${n3.leadId}/archive`, repA).expect(200);
      const res = await get('/api/notifications', repA).expect(200);
      expect(res.body.data).toHaveLength(3);
      expect(res.body.data[0].leadId).toBe(n3.leadId);
    });
  });
});
