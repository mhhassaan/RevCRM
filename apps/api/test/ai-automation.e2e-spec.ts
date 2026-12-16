import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AI_PROVIDER } from '../src/ai/ai.provider';
import { AiProviderException, AiTimeoutException } from '../src/ai/ai.errors';
import { AutomationService, RULE_LEAD_QUALIFIED_FOLLOW_UP } from '../src/automation/automation.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { configureApp } from '../src/setup';

const PASSWORD = 'Password123!';
type Who = { id: string; cookie: string };

describe('AI assistant + automation (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let automation: AutomationService;
  const http = () => request(app.getHttpServer());

  // The AI provider is always mocked: no network, no key
  const provider = { model: 'mock-model', complete: jest.fn() };
  const goodSummary = JSON.stringify({ summary: 'A solid lead.', followUps: ['Call them', 'Send info'] });
  const goodDraft = JSON.stringify({ subject: 'Hello Jane', body: 'Hi Jane,\n\nThanks.\n\nSara' });

  let admin: Who;
  let repA: Who;
  let repB: Who;
  let lead: { id: string };

  async function makeUser(email: string, role: Role = Role.SALES_REP): Promise<Who> {
    const u = await prisma.user.create({ data: { email, name: `${email.split('@')[0]} Tester`, role, passwordHash: bcrypt.hashSync(PASSWORD, 4) } });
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
    await prisma.contact.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AI_PROVIDER).useValue(provider)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    automation = app.get(AutomationService);
  });
  afterAll(async () => { await wipe(); await app.close(); });

  beforeEach(async () => {
    await wipe();
    provider.complete.mockReset();
    admin = await makeUser('admin@test.local', Role.ADMIN);
    repA = await makeUser('repa@test.local');
    repB = await makeUser('repb@test.local');
    lead = await prisma.lead.create({
      data: { name: 'Jane Doe', email: 'jane.secret@example.com', phone: '+1-555-0199', companyName: 'Acme', ownerId: repA.id, notes: 'Wants a demo' },
    });
  });

  const post = (path: string, who: Who, body: object = {}) => http().post(path).set('Cookie', who.cookie).send(body);
  const patch = (path: string, who: Who, body: object) => http().patch(path).set('Cookie', who.cookie).send(body);
  const autoTasks = (leadId = lead.id) => prisma.task.findMany({ where: { leadId, source: 'AUTOMATION' } });

  describe('AI', () => {
    it('summary: 200 with the expected shape, and requires login', async () => {
      provider.complete.mockResolvedValue(goodSummary);
      const res = await post(`/api/ai/leads/${lead.id}/summary`, repA).expect(200);
      expect(res.body).toMatchObject({ summary: 'A solid lead.', followUps: ['Call them', 'Send info'], model: 'mock-model' });
      expect(new Date(res.body.generatedAt).getTime()).not.toBeNaN();
      await http().post(`/api/ai/leads/${lead.id}/summary`).expect(401);
    });

    it('email draft: 200 with subject/body, options reach the prompt, bad options -> 400', async () => {
      provider.complete.mockResolvedValue(goodDraft);
      const res = await post(`/api/ai/leads/${lead.id}/email-draft`, repA, { purpose: 'INTRO', tone: 'FRIENDLY', instructions: 'mention the demo' }).expect(200);
      expect(res.body).toMatchObject({ subject: 'Hello Jane', body: expect.stringContaining('Hi Jane'), model: 'mock-model' });
      const prompt = JSON.stringify(provider.complete.mock.calls[0][0]);
      expect(prompt).toContain('introduction');
      expect(prompt).toContain('mention the demo');
      await post(`/api/ai/leads/${lead.id}/email-draft`, repA, { tone: 'ANGRY' }).expect(400);
      await post(`/api/ai/leads/${lead.id}/email-draft`, repA, { instructions: 'x'.repeat(501) }).expect(400);
    });

    it("a rep cannot use AI on another rep's lead (404), an admin can", async () => {
      provider.complete.mockResolvedValue(goodSummary);
      await post(`/api/ai/leads/${lead.id}/summary`, repB).expect(404);
      await post(`/api/ai/leads/${lead.id}/email-draft`, repB).expect(404);
      expect(provider.complete).not.toHaveBeenCalled();
      await post(`/api/ai/leads/${lead.id}/summary`, admin).expect(200);
    });

    it('provider timeout -> 504 with the consistent error body', async () => {
      provider.complete.mockRejectedValue(new AiTimeoutException());
      const res = await post(`/api/ai/leads/${lead.id}/summary`, repA).expect(504);
      expect(res.body).toMatchObject({ statusCode: 504, error: 'Gateway Timeout', message: 'AI provider timed out', path: `/api/ai/leads/${lead.id}/summary` });
      expect(res.body.timestamp).toBeDefined();
    });

    it('provider error -> 502; garbage output -> 502 invalid response', async () => {
      provider.complete.mockRejectedValue(new AiProviderException());
      const err = await post(`/api/ai/leads/${lead.id}/email-draft`, repA).expect(502);
      expect(err.body).toMatchObject({ statusCode: 502, message: 'AI provider error' });

      provider.complete.mockResolvedValue('Sorry, I cannot do that');
      const bad = await post(`/api/ai/leads/${lead.id}/summary`, repA).expect(502);
      expect(bad.body.message).toBe('AI returned an invalid response');
      provider.complete.mockResolvedValue('{"subject":"","body":""}');
      await post(`/api/ai/leads/${lead.id}/email-draft`, repA).expect(502);
    });

    it('does not send the lead email or phone to the provider', async () => {
      provider.complete.mockResolvedValue(goodSummary);
      await post(`/api/ai/leads/${lead.id}/summary`, repA).expect(200);
      provider.complete.mockResolvedValue(goodDraft);
      await post(`/api/ai/leads/${lead.id}/email-draft`, repA).expect(200);
      expect(provider.complete).toHaveBeenCalledTimes(2);
      for (const [messages] of provider.complete.mock.calls) {
        const sent = JSON.stringify(messages);
        expect(sent).toContain('Jane Doe');
        expect(sent).toContain('Wants a demo');
        expect(sent).not.toContain('jane.secret@example.com');
        expect(sent).not.toContain('555-0199');
      }
    });

    it('AI calls do not modify any CRM record', async () => {
      const before = await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } });
      provider.complete.mockResolvedValue(goodSummary);
      await post(`/api/ai/leads/${lead.id}/summary`, repA).expect(200);
      provider.complete.mockResolvedValue(goodDraft);
      await post(`/api/ai/leads/${lead.id}/email-draft`, repA).expect(200);
      const after = await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } });
      expect(after).toEqual(before); // includes updatedAt
      expect(await prisma.activity.count()).toBe(0);
      expect(await prisma.task.count()).toBe(0);
    });
  });

  describe('Automation: lead qualified -> follow-up task', () => {
    it('PATCH to QUALIFIED creates exactly one AUTOMATION task for the owner', async () => {
      await patch(`/api/leads/${lead.id}`, repA, { status: 'QUALIFIED' }).expect(200);
      const tasks = await autoTasks();
      expect(tasks).toHaveLength(1);
      expect(tasks[0]).toMatchObject({
        title: 'Follow up with qualified lead: Jane Doe', assigneeId: repA.id, createdById: null, status: 'PENDING', source: 'AUTOMATION',
      });
      const days = (tasks[0].dueDate.getTime() - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(1.9);
      expect(days).toBeLessThan(2.1);
      const runs = await prisma.automationRun.findMany();
      expect(runs).toHaveLength(1);
      expect(runs[0]).toMatchObject({ rule: RULE_LEAD_QUALIFIED_FOLLOW_UP, entityId: lead.id, taskId: tasks[0].id });
    });

    it('the rep sees the task in their task list with source AUTOMATION', async () => {
      await patch(`/api/leads/${lead.id}`, repA, { status: 'QUALIFIED' }).expect(200);
      const res = await http().get(`/api/tasks?leadId=${lead.id}`).set('Cookie', repA.cookie).expect(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].source).toBe('AUTOMATION');
    });

    it('QUALIFIED -> CONTACTED -> QUALIFIED again still leaves one task (once per lead)', async () => {
      await patch(`/api/leads/${lead.id}`, repA, { status: 'QUALIFIED' }).expect(200);
      await patch(`/api/leads/${lead.id}`, repA, { status: 'CONTACTED' }).expect(200);
      await patch(`/api/leads/${lead.id}`, repA, { status: 'QUALIFIED' }).expect(200);
      await patch(`/api/leads/${lead.id}`, repA, { status: 'QUALIFIED' }).expect(200); // not even a change
      expect(await autoTasks()).toHaveLength(1);
      expect(await prisma.automationRun.count()).toBe(1);
    });

    it('replaying the same event (processLeadQualified) creates nothing new', async () => {
      await patch(`/api/leads/${lead.id}`, repA, { status: 'QUALIFIED' }).expect(200);
      expect(await automation.processLeadQualified(lead.id, repA.id)).toBe(false);
      expect(await automation.processLeadQualified(lead.id, repA.id)).toBe(false);
      expect(await autoTasks()).toHaveLength(1);
      expect(await prisma.automationRun.count()).toBe(1);
    });

    it('replay on a fresh lead creates the task once, then never again', async () => {
      const results = await Promise.all([
        automation.processLeadQualified(lead.id, repA.id),
        automation.processLeadQualified(lead.id, repA.id),
        automation.processLeadQualified(lead.id, repA.id),
      ]);
      expect(results.filter(Boolean)).toHaveLength(1);
      expect(await autoTasks()).toHaveLength(1);
    });

    it('two concurrent PATCHes to QUALIFIED -> one task, one run, both requests succeed', async () => {
      const [a, b] = await Promise.all([
        patch(`/api/leads/${lead.id}`, repA, { status: 'QUALIFIED' }),
        patch(`/api/leads/${lead.id}`, repA, { status: 'QUALIFIED' }),
      ]);
      expect([a.status, b.status]).toEqual([200, 200]);
      expect(await autoTasks()).toHaveLength(1);
      expect(await prisma.automationRun.count()).toBe(1);
    });

    it('creating a lead directly as QUALIFIED creates one follow-up task; other statuses create none', async () => {
      const followUps = (leadId: string) => prisma.task.findMany({ where: { leadId, title: { startsWith: 'Follow up with qualified lead' } } });
      const q = await post('/api/leads', repA, { name: 'Direct Q', status: 'QUALIFIED' }).expect(201);
      expect(await followUps(q.body.id)).toHaveLength(1);
      const n = await post('/api/leads', repA, { name: 'Plain', status: 'NEW' }).expect(201);
      expect(await followUps(n.body.id)).toHaveLength(0);
      // (the First contact task every new lead gets is covered in automation-rules.e2e-spec.ts)
    });

    it('other status changes create no task', async () => {
      for (const status of ['CONTACTED', 'CONVERTED', 'LOST']) await patch(`/api/leads/${lead.id}`, repA, { status }).expect(200);
      expect(await prisma.task.count()).toBe(0);
      expect(await prisma.automationRun.count()).toBe(0);
    });

    it('an unowned lead qualified by an admin is assigned to the admin', async () => {
      const unowned = await prisma.lead.create({ data: { name: 'Nobody', ownerId: null } });
      await patch(`/api/leads/${unowned.id}`, admin, { status: 'QUALIFIED' }).expect(200);
      expect((await autoTasks(unowned.id))[0].assigneeId).toBe(admin.id);
    });
  });
});
