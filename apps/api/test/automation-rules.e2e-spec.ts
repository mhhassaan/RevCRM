import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AutomationService } from '../src/automation/automation.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { configureApp } from '../src/setup';
import { resetAutomationRules, setAutomationRule } from './automation-rules.util';

const PASSWORD = 'Password123!';
const DAY = 86_400_000;
type Who = { id: string; cookie: string };

const FIRST = 'LEAD_CREATED_FIRST_CONTACT';
const QUALIFIED = 'LEAD_QUALIFIED_FOLLOW_UP';
const PROPOSAL = 'DEAL_PROPOSAL_FOLLOW_UP';
const KICKOFF = 'DEAL_WON_KICKOFF';

describe('Automation rules (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let automation: AutomationService;
  const http = () => request(app.getHttpServer());

  let admin: Who;
  let repA: Who;
  let repB: Who;
  let lead: { id: string }; // owned by repA, status NEW (created directly, so no First contact task)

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
    // AutomationRule is configuration: never deleted here (specs restore it with resetAutomationRules)
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    automation = app.get(AutomationService);
  });
  afterAll(async () => {
    await resetAutomationRules(prisma);
    await wipe();
    await app.close();
  });

  beforeEach(async () => {
    await resetAutomationRules(prisma);
    await wipe();
    admin = await makeUser('admin@test.local', Role.ADMIN);
    repA = await makeUser('repa@test.local');
    repB = await makeUser('repb@test.local');
    lead = await prisma.lead.create({ data: { name: 'Jane Doe', ownerId: repA.id } });
  });
  afterEach(() => jest.restoreAllMocks());

  const get = (path: string, who: Who) => http().get(path).set('Cookie', who.cookie);
  const post = (path: string, who: Who, body: object = {}) => http().post(path).set('Cookie', who.cookie).send(body);
  const patch = (path: string, who: Who, body: object = {}) => http().patch(path).set('Cookie', who.cookie).send(body);
  const newLead = async (who: Who, body: object = {}) => (await post('/api/leads', who, { name: 'Fresh Lead', ...body }).expect(201)).body;
  const newDeal = async (who: Who, leadId: string, body: object = {}) =>
    (await post('/api/deals', who, { title: 'Big Deal', value: 1000, leadId, ...body }).expect(201)).body;
  const moveDeal = (dealId: string, who: Who, stage: string) => patch(`/api/deals/${dealId}/stage`, who, { stage });
  const tasksOf = (where: object) => prisma.task.findMany({ where: { source: 'AUTOMATION', ...where }, orderBy: { createdAt: 'asc' } });
  const runs = (rule: string) => prisma.automationRun.count({ where: { rule } });
  const days = (d: Date) => (d.getTime() - Date.now()) / DAY;

  // ---------------------------------------------------------------- LEAD_CREATED_FIRST_CONTACT
  describe(FIRST, () => {
    it('a new lead gets one First contact task for its owner, due in 1 day, with a run row', async () => {
      const created = await newLead(repA);
      const tasks = await tasksOf({ leadId: created.id });
      expect(tasks).toHaveLength(1);
      expect(tasks[0]).toMatchObject({ title: 'First contact: Fresh Lead', assigneeId: repA.id, createdById: null, status: 'PENDING', source: 'AUTOMATION', dealId: null });
      expect(days(tasks[0].dueDate)).toBeGreaterThan(0.99);
      expect(days(tasks[0].dueDate)).toBeLessThan(1.01);
      expect(await prisma.automationRun.findFirstOrThrow({ where: { rule: FIRST, entityId: created.id } })).toMatchObject({ taskId: tasks[0].id });
    });

    it('does not fire again on later updates, status changes or restores', async () => {
      const created = await newLead(repA);
      await patch(`/api/leads/${created.id}`, repA, { status: 'CONTACTED', notes: 'x' }).expect(200);
      await post(`/api/leads/${created.id}/archive`, repA).expect(200);
      await post(`/api/leads/${created.id}/restore`, repA).expect(200);
      expect(await tasksOf({ leadId: created.id, title: { startsWith: 'First contact' } })).toHaveLength(1);
      expect(await runs(FIRST)).toBe(1);
    });

    it('assignee is the owner, falling back to the actor for an unowned lead', async () => {
      const forRep = await newLead(admin, { ownerId: repB.id });
      expect((await tasksOf({ leadId: forRep.id }))[0].assigneeId).toBe(repB.id);
      const unowned = await newLead(admin, { ownerId: null });
      expect((await tasksOf({ leadId: unowned.id }))[0].assigneeId).toBe(admin.id);
    });

    it('notifies the assignee unless they created the lead themselves', async () => {
      await newLead(repA);
      expect(await prisma.notification.count({ where: { type: 'AUTOMATION_TASK_CREATED' } })).toBe(0);
      const forB = await newLead(admin, { ownerId: repB.id });
      const notes = await prisma.notification.findMany({ where: { userId: repB.id, type: 'AUTOMATION_TASK_CREATED' } });
      expect(notes).toHaveLength(1);
      expect(notes[0]).toMatchObject({ title: 'First contact: Fresh Lead', leadId: forB.id, actorId: admin.id, body: 'Created automatically when the lead was created.' });
    });

    it('a lead created as Qualified gets both tasks, each once', async () => {
      const q = await newLead(repA, { status: 'QUALIFIED' });
      const titles = (await tasksOf({ leadId: q.id })).map((t) => t.title).sort();
      expect(titles).toEqual(['First contact: Fresh Lead', 'Follow up with qualified lead: Fresh Lead']);
    });

    it('CSV import: every row gets its task inside the same transaction', async () => {
      const res = await post('/api/leads/import', repA, { csv: 'Name,Email\nOne,one@x.com\nTwo,two@x.com\n', dryRun: false }).expect(200);
      expect(res.body.imported).toBe(2);
      expect((await tasksOf({})).map((t) => t.title).sort()).toEqual(['First contact: One', 'First contact: Two']);
      expect(await runs(FIRST)).toBe(2);
    });
  });

  // ---------------------------------------------------------------- LEAD_QUALIFIED_FOLLOW_UP (settings only; behaviour: ai-automation spec)
  describe(QUALIFIED, () => {
    it('keeps its exact title and a default of 2 days', async () => {
      await patch(`/api/leads/${lead.id}`, repA, { status: 'QUALIFIED' }).expect(200);
      const [task] = await tasksOf({ leadId: lead.id });
      expect(task.title).toBe('Follow up with qualified lead: Jane Doe');
      expect(days(task.dueDate)).toBeGreaterThan(1.99);
      expect(days(task.dueDate)).toBeLessThan(2.01);
    });
  });

  // ---------------------------------------------------------------- DEAL_PROPOSAL_FOLLOW_UP
  describe(PROPOSAL, () => {
    it('moving a deal to Proposal creates one task linked to the deal, due in 3 days, for the deal owner', async () => {
      const deal = await newDeal(repA, lead.id);
      expect(await tasksOf({ dealId: deal.id })).toHaveLength(0);
      await moveDeal(deal.id, repA, 'PROPOSAL').expect(200);
      const tasks = await tasksOf({ dealId: deal.id });
      expect(tasks).toHaveLength(1);
      expect(tasks[0]).toMatchObject({ title: 'Follow up on proposal: Big Deal', assigneeId: repA.id, createdById: null, dealId: deal.id, leadId: null });
      expect(days(tasks[0].dueDate)).toBeGreaterThan(2.99);
      expect(days(tasks[0].dueDate)).toBeLessThan(3.01);
      expect(await prisma.automationRun.findFirstOrThrow({ where: { rule: PROPOSAL, entityId: deal.id } })).toMatchObject({ taskId: tasks[0].id });
    });

    it('leaving and re-entering Proposal does not create another task', async () => {
      const deal = await newDeal(repA, lead.id);
      await moveDeal(deal.id, repA, 'PROPOSAL').expect(200);
      await moveDeal(deal.id, repA, 'NEGOTIATION').expect(200);
      await moveDeal(deal.id, repA, 'PROPOSAL').expect(200);
      await moveDeal(deal.id, repA, 'PROPOSAL').expect(200); // same stage is a no-op (no history, no second task)
      expect(await tasksOf({ dealId: deal.id })).toHaveLength(1);
      expect(await runs(PROPOSAL)).toBe(1);
    });

    it('a deal created directly in Proposal fires; other stages do not', async () => {
      const direct = await newDeal(repA, lead.id, { stage: 'PROPOSAL' });
      expect(await tasksOf({ dealId: direct.id })).toHaveLength(1);
      const plain = await newDeal(repA, lead.id, { stage: 'IN_DISCUSSION' });
      await moveDeal(plain.id, repA, 'NEGOTIATION').expect(200);
      expect(await tasksOf({ dealId: plain.id })).toHaveLength(0);
    });

    it('an admin moving a rep\'s deal assigns the rep and notifies them about the deal', async () => {
      const deal = await newDeal(repA, lead.id);
      await moveDeal(deal.id, admin, 'PROPOSAL').expect(200);
      expect((await tasksOf({ dealId: deal.id }))[0].assigneeId).toBe(repA.id);
      const notes = await prisma.notification.findMany({ where: { userId: repA.id, type: 'AUTOMATION_TASK_CREATED' } });
      expect(notes).toHaveLength(1);
      expect(notes[0]).toMatchObject({ title: 'Follow up on proposal: Big Deal', dealId: deal.id, leadId: null, actorId: admin.id, body: 'Created automatically when the deal moved to Proposal.' });
    });

    it('the owner moving their own deal gets the task but no automation notification', async () => {
      const deal = await newDeal(repA, lead.id);
      await moveDeal(deal.id, repA, 'PROPOSAL').expect(200);
      expect(await tasksOf({ dealId: deal.id })).toHaveLength(1);
      expect(await prisma.notification.count({ where: { type: 'AUTOMATION_TASK_CREATED' } })).toBe(0);
    });

    it('the task shows in the rep\'s task list as AUTOMATION; another rep does not see it', async () => {
      const deal = await newDeal(repA, lead.id);
      await moveDeal(deal.id, repA, 'PROPOSAL').expect(200);
      const mine = await get(`/api/tasks?dealId=${deal.id}`, repA).expect(200);
      expect(mine.body.data).toHaveLength(1);
      expect(mine.body.data[0].source).toBe('AUTOMATION');
      expect((await get(`/api/tasks?dealId=${deal.id}`, repB).expect(200)).body.data).toHaveLength(0);
    });
  });

  // ---------------------------------------------------------------- DEAL_WON_KICKOFF
  describe(KICKOFF, () => {
    it('Won creates a kick-off task (1 day, linked to the deal); the lead is converted with a note by the actor', async () => {
      const deal = await newDeal(repA, lead.id, { stage: 'NEGOTIATION' });
      await moveDeal(deal.id, repA, 'WON').expect(200);

      const tasks = await tasksOf({ dealId: deal.id });
      expect(tasks).toHaveLength(1);
      expect(tasks[0]).toMatchObject({ title: 'Kick-off: Big Deal', assigneeId: repA.id, createdById: null, dealId: deal.id });
      expect(days(tasks[0].dueDate)).toBeGreaterThan(0.99);
      expect(days(tasks[0].dueDate)).toBeLessThan(1.01);

      expect((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).status).toBe('CONVERTED');
      const activities = await prisma.activity.findMany({ where: { leadId: lead.id } });
      expect(activities).toHaveLength(1);
      expect(activities[0]).toMatchObject({ type: 'NOTE', body: 'Status set to Converted because deal Big Deal was won', authorId: repA.id });
      expect(await runs(KICKOFF)).toBe(1);
    });

    it('converting the lead triggers no lead rule (no Qualified follow-up, no First contact)', async () => {
      const deal = await newDeal(repA, lead.id);
      await moveDeal(deal.id, repA, 'WON').expect(200);
      expect(await runs(QUALIFIED)).toBe(0);
      expect(await runs(FIRST)).toBe(0);
      expect(await tasksOf({ leadId: lead.id })).toHaveLength(0);
    });

    it('is atomic: if anything fails after the rule ran, the stage, lead, task, run and note are all rolled back', async () => {
      const deal = await newDeal(repA, lead.id);
      const original = automation.onDealStageChanged.bind(automation);
      jest.spyOn(automation, 'onDealStageChanged').mockImplementationOnce(async (tx, change) => {
        await original(tx, change);
        throw new Error('boom after the rule');
      });
      await moveDeal(deal.id, repA, 'WON').expect(500);
      expect((await prisma.deal.findUniqueOrThrow({ where: { id: deal.id } })).stage).toBe('NEW_OPPORTUNITY');
      expect((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).status).toBe('NEW');
      expect(await prisma.task.count()).toBe(0);
      expect(await prisma.automationRun.count()).toBe(0);
      expect(await prisma.activity.count()).toBe(0);
      expect(await prisma.notification.count()).toBe(0);
      // and nothing is used up: the retry works
      await moveDeal(deal.id, repA, 'WON').expect(200);
      expect(await tasksOf({ dealId: deal.id })).toHaveLength(1);
    });

    it('Won -> Lost -> Won again: one kick-off task; the lead stays Converted and is not converted twice', async () => {
      const deal = await newDeal(repA, lead.id);
      await moveDeal(deal.id, repA, 'WON').expect(200);
      await moveDeal(deal.id, repA, 'LOST').expect(200); // moving the deal back does NOT un-convert the lead
      expect((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).status).toBe('CONVERTED');
      await moveDeal(deal.id, repA, 'WON').expect(200);
      expect(await tasksOf({ dealId: deal.id })).toHaveLength(1);
      expect(await prisma.activity.count({ where: { leadId: lead.id } })).toBe(1);
      expect(await prisma.leadStatusHistory.count({ where: { leadId: lead.id } })).toBe(1);
    });

    it('a lead someone reopened is converted again when a deal moves into Won again', async () => {
      const deal = await newDeal(repA, lead.id);
      await moveDeal(deal.id, repA, 'WON').expect(200);
      await moveDeal(deal.id, repA, 'LOST').expect(200);
      await patch(`/api/leads/${lead.id}`, repA, { status: 'CONTACTED' }).expect(200);
      await moveDeal(deal.id, repA, 'WON').expect(200);
      expect((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).status).toBe('CONVERTED');
      expect(await prisma.activity.count({ where: { leadId: lead.id } })).toBe(2);
      expect(await tasksOf({ dealId: deal.id })).toHaveLength(1); // the rule itself still fires once per deal
    });

    it('with the rule disabled, Won still converts the lead and writes the note, but no kick-off task', async () => {
      await patch(`/api/automation/rules/${KICKOFF}`, admin, { enabled: false }).expect(200);
      const deal = await newDeal(repA, lead.id);
      await moveDeal(deal.id, repA, 'WON').expect(200);
      expect((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).status).toBe('CONVERTED');
      const notes = await prisma.activity.findMany({ where: { leadId: lead.id } });
      expect(notes.map((a) => a.body)).toEqual(['Status set to Converted because deal Big Deal was won']);
      expect(await tasksOf({ dealId: deal.id })).toHaveLength(0);
      expect(await runs(KICKOFF)).toBe(0);
      const history = await prisma.leadStatusHistory.findMany({ where: { leadId: lead.id } });
      expect(history).toHaveLength(1);
      expect(history[0]).toMatchObject({ fromStatus: 'NEW', toStatus: 'CONVERTED', changedById: repA.id });
    });

    it('a lead that is already Converted gets no status change and no note, but the task is created', async () => {
      await prisma.lead.update({ where: { id: lead.id }, data: { status: 'CONVERTED' } });
      const before = (await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).updatedAt;
      const deal = await newDeal(repA, lead.id);
      await moveDeal(deal.id, repA, 'WON').expect(200);
      expect(await tasksOf({ dealId: deal.id })).toHaveLength(1);
      expect(await prisma.activity.count()).toBe(0);
      expect((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).updatedAt).toEqual(before);
    });

    it('an archived lead is not converted (the task is still created)', async () => {
      // A Lost deal is not archived with its lead, so it can still be re-opened as Won afterwards
      const deal = await newDeal(repA, lead.id, { stage: 'LOST' });
      await post(`/api/leads/${lead.id}/archive`, repA).expect(200);
      await moveDeal(deal.id, repA, 'WON').expect(200);
      expect((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).status).toBe('NEW');
      expect(await prisma.activity.count()).toBe(0);
      expect(await tasksOf({ dealId: deal.id })).toHaveLength(1);
    });

    it('a deal created already Won fires too; a second won deal of the same lead adds a task but no second note', async () => {
      const first = await newDeal(repA, lead.id, { stage: 'WON' });
      expect(await tasksOf({ dealId: first.id })).toHaveLength(1);
      expect((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).status).toBe('CONVERTED');
      const second = await newDeal(repA, lead.id, { title: 'Second', stage: 'WON' });
      expect(await tasksOf({ dealId: second.id })).toHaveLength(1);
      expect(await prisma.activity.count({ where: { leadId: lead.id } })).toBe(1);
    });

    it('an admin winning a rep\'s deal: task for the rep, the note is authored by the admin, rep is notified', async () => {
      const deal = await newDeal(repA, lead.id);
      await moveDeal(deal.id, admin, 'WON').expect(200);
      expect((await tasksOf({ dealId: deal.id }))[0].assigneeId).toBe(repA.id);
      expect((await prisma.activity.findFirstOrThrow({ where: { leadId: lead.id } })).authorId).toBe(admin.id);
      const notes = await prisma.notification.findMany({ where: { userId: repA.id, type: 'AUTOMATION_TASK_CREATED' } });
      expect(notes).toHaveLength(1);
      expect(notes[0]).toMatchObject({ title: 'Kick-off: Big Deal', dealId: deal.id, body: 'Created automatically when the deal was won.' });
    });

    it('the rep sees the Converted status and the note on the lead detail', async () => {
      const deal = await newDeal(repA, lead.id);
      await moveDeal(deal.id, repA, 'WON').expect(200);
      const detail = await get(`/api/leads/${lead.id}`, repA).expect(200);
      expect(detail.body.status).toBe('CONVERTED');
      expect(detail.body.activities[0].body).toBe('Status set to Converted because deal Big Deal was won');
    });
  });

  // ---------------------------------------------------------------- settings
  describe('settings', () => {
    it('dueInDays is honoured by every rule', async () => {
      await setAutomationRule(prisma, FIRST, { dueInDays: 5 });
      await setAutomationRule(prisma, QUALIFIED, { dueInDays: 7 });
      await setAutomationRule(prisma, PROPOSAL, { dueInDays: 10 });
      await setAutomationRule(prisma, KICKOFF, { dueInDays: 30 });
      const q = await newLead(repA, { status: 'QUALIFIED' });
      const byTitle = Object.fromEntries((await tasksOf({ leadId: q.id })).map((t) => [t.title.split(':')[0], days(t.dueDate)]));
      expect(byTitle['First contact']).toBeCloseTo(5, 1);
      expect(byTitle['Follow up with qualified lead']).toBeCloseTo(7, 1);
      const deal = await newDeal(repA, lead.id);
      await moveDeal(deal.id, repA, 'PROPOSAL').expect(200);
      await moveDeal(deal.id, repA, 'WON').expect(200);
      const dealTasks = Object.fromEntries((await tasksOf({ dealId: deal.id })).map((t) => [t.title.split(':')[0], days(t.dueDate)]));
      expect(dealTasks['Follow up on proposal']).toBeCloseTo(10, 1);
      expect(dealTasks['Kick-off']).toBeCloseTo(30, 1);
    });

    it('a disabled rule creates no task, no run row and no notification (the Won conversion is not a rule)', async () => {
      for (const key of [FIRST, QUALIFIED, PROPOSAL, KICKOFF]) await patch(`/api/automation/rules/${key}`, admin, { enabled: false }).expect(200);
      const created = await newLead(admin, { ownerId: repB.id, status: 'QUALIFIED' });
      const deal = await newDeal(repA, lead.id);
      await moveDeal(deal.id, repA, 'PROPOSAL').expect(200);
      await moveDeal(deal.id, repA, 'WON').expect(200);
      expect(await prisma.task.count()).toBe(0);
      expect(await prisma.automationRun.count()).toBe(0);
      expect(await prisma.notification.count({ where: { type: 'AUTOMATION_TASK_CREATED' } })).toBe(0);
      expect((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).status).toBe('CONVERTED');
      expect(await prisma.activity.count()).toBe(1); // only the conversion note
      expect(created.status).toBe('QUALIFIED'); // the lead itself was still created
    });

    it('disabled is not used up: re-enabling fires on the next new event, with no back-fill', async () => {
      await patch(`/api/automation/rules/${QUALIFIED}`, admin, { enabled: false }).expect(200);
      await patch(`/api/leads/${lead.id}`, repA, { status: 'QUALIFIED' }).expect(200);
      expect(await runs(QUALIFIED)).toBe(0);

      await patch(`/api/automation/rules/${QUALIFIED}`, admin, { enabled: true }).expect(200);
      expect(await tasksOf({ leadId: lead.id })).toHaveLength(0); // turning on does not back-fill

      await patch(`/api/leads/${lead.id}`, repA, { status: 'CONTACTED' }).expect(200);
      await patch(`/api/leads/${lead.id}`, repA, { status: 'QUALIFIED' }).expect(200);
      expect(await tasksOf({ leadId: lead.id })).toHaveLength(1);
      expect(await runs(QUALIFIED)).toBe(1);
    });

    it('disabling one rule leaves the others working', async () => {
      await patch(`/api/automation/rules/${FIRST}`, admin, { enabled: false }).expect(200);
      const q = await newLead(repA, { status: 'QUALIFIED' });
      expect((await tasksOf({ leadId: q.id })).map((t) => t.title)).toEqual(['Follow up with qualified lead: Fresh Lead']);
    });

    it('a missing rule row behaves like the code default (enabled, default days)', async () => {
      await prisma.automationRule.delete({ where: { key: FIRST } });
      const created = await newLead(repA);
      const [task] = await tasksOf({ leadId: created.id });
      expect(task.title).toBe('First contact: Fresh Lead');
      expect(days(task.dueDate)).toBeCloseTo(1, 1);
      const list = await get('/api/automation/rules', repA).expect(200);
      expect(list.body.find((r: { key: string }) => r.key === FIRST)).toMatchObject({ enabled: true, dueInDays: 1, updatedAt: null, updatedBy: null });
    });

    it('the database rejects due days outside 1..30', async () => {
      await expect(prisma.automationRule.update({ where: { key: FIRST }, data: { dueInDays: 0 } })).rejects.toThrow();
      await expect(prisma.automationRule.update({ where: { key: FIRST }, data: { dueInDays: 31 } })).rejects.toThrow();
    });

    it('the migration ships all four rules enabled with the default days', async () => {
      const rows = await prisma.automationRule.findMany({ orderBy: { key: 'asc' } });
      expect(rows.map((r) => [r.key, r.enabled, r.dueInDays])).toEqual([
        [KICKOFF, true, 1], [PROPOSAL, true, 3], [FIRST, true, 1], [QUALIFIED, true, 2],
      ].sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
    });
  });

  // ---------------------------------------------------------------- API
  describe('GET /api/automation/rules', () => {
    it('requires login; any signed-in user can read; returns the four rules with the documented shape', async () => {
      await http().get('/api/automation/rules').expect(401);
      const res = await get('/api/automation/rules', repA).expect(200);
      expect(res.body.map((r: { key: string }) => r.key)).toEqual([FIRST, QUALIFIED, PROPOSAL, KICKOFF]);
      for (const r of res.body) {
        expect(Object.keys(r).sort()).toEqual([
          'action', 'defaultDueInDays', 'dueInDays', 'enabled', 'key', 'lastRunAt', 'name', 'runCount', 'trigger', 'updatedAt', 'updatedBy',
        ]);
        expect(r).toMatchObject({ enabled: true, runCount: 0, lastRunAt: null, updatedBy: null });
        expect(new Date(r.updatedAt).getTime()).not.toBeNaN();
      }
      expect(res.body[0]).toMatchObject({ name: 'First contact', dueInDays: 1, defaultDueInDays: 1 });
      expect(res.body[3]).toMatchObject({ dueInDays: 1, defaultDueInDays: 1 });
      expect(res.body[2]).toMatchObject({ dueInDays: 3, defaultDueInDays: 3 });
    });

    it('runCount and lastRunAt count every rep\'s runs per rule', async () => {
      await newLead(repA);
      await newLead(repB);
      const before = Date.now();
      await newLead(repA, { status: 'QUALIFIED' });
      const res = await get('/api/automation/rules', repB).expect(200);
      const by = (key: string) => res.body.find((r: { key: string }) => r.key === key);
      expect(by(FIRST).runCount).toBe(3);
      expect(by(QUALIFIED).runCount).toBe(1);
      expect(by(PROPOSAL).runCount).toBe(0);
      expect(new Date(by(FIRST).lastRunAt).getTime()).toBeGreaterThanOrEqual(before - 5000);
      expect(by(PROPOSAL).lastRunAt).toBeNull();
    });
  });

  describe('PATCH /api/automation/rules/:key', () => {
    const url = (key: string) => `/api/automation/rules/${key}`;

    it('admin can switch off and change days; returns the updated rule with updatedBy and counts', async () => {
      await newLead(repA);
      const res = await patch(url(FIRST), admin, { enabled: false, dueInDays: 4 }).expect(200);
      expect(res.body).toMatchObject({
        key: FIRST, enabled: false, dueInDays: 4, defaultDueInDays: 1, runCount: 1, updatedBy: { id: admin.id, name: 'admin Tester' },
      });
      expect(res.body.lastRunAt).not.toBeNull();
      const list = await get('/api/automation/rules', repA).expect(200);
      expect(list.body[0]).toMatchObject({ key: FIRST, enabled: false, dueInDays: 4, updatedBy: { id: admin.id } });
    });

    it('either field alone works and leaves the other untouched', async () => {
      await patch(url(PROPOSAL), admin, { dueInDays: 9 }).expect(200);
      const a = await patch(url(PROPOSAL), admin, { enabled: false }).expect(200);
      expect(a.body).toMatchObject({ enabled: false, dueInDays: 9 });
      const b = await patch(url(PROPOSAL), admin, { dueInDays: 30 }).expect(200);
      expect(b.body).toMatchObject({ enabled: false, dueInDays: 30 });
      await patch(url(PROPOSAL), admin, { dueInDays: 1 }).expect(200);
    });

    it('rejects a rep (403) and anonymous (401) without changing anything', async () => {
      await patch(url(FIRST), repA, { enabled: false }).expect(403);
      await http().patch(url(FIRST)).send({ enabled: false }).expect(401);
      expect((await prisma.automationRule.findUniqueOrThrow({ where: { key: FIRST } })).enabled).toBe(true);
    });

    it('unknown key is 404 (even with an empty body); keys are case sensitive', async () => {
      await patch(url('NOPE'), admin, { enabled: false }).expect(404);
      await patch(url('NOPE'), admin, {}).expect(404);
      await patch(url('first_contact'), admin, { enabled: false }).expect(404);
      await patch(url('toString'), admin, { enabled: false }).expect(404);
    });

    it('validates the body: empty, out-of-range, non-integer, wrong types, unknown fields', async () => {
      await patch(url(FIRST), admin, {}).expect(400);
      for (const dueInDays of [0, 31, -1, 1.5, '3', null, 'abc']) {
        await patch(url(FIRST), admin, { dueInDays }).expect(400);
      }
      for (const enabled of ['yes', 1, null]) await patch(url(FIRST), admin, { enabled }).expect(400);
      await patch(url(FIRST), admin, { enabled: true, name: 'Hacked' }).expect(400);
      await patch(url(FIRST), admin, { key: 'X' }).expect(400);
      const row = await prisma.automationRule.findUniqueOrThrow({ where: { key: FIRST } });
      expect(row).toMatchObject({ enabled: true, dueInDays: 1 });
    });

    it('accepts the boundaries 1 and 30', async () => {
      await patch(url(FIRST), admin, { dueInDays: 1 }).expect(200);
      await patch(url(FIRST), admin, { dueInDays: 30 }).expect(200);
    });

    it('updatedBy goes back to null when the editor is deleted', async () => {
      const temp = await makeUser('temp-admin@test.local', Role.ADMIN);
      await patch(url(FIRST), temp, { dueInDays: 2 }).expect(200);
      await prisma.user.delete({ where: { id: temp.id } });
      const list = await get('/api/automation/rules', admin).expect(200);
      expect(list.body[0].updatedBy).toBeNull();
    });
  });
});
