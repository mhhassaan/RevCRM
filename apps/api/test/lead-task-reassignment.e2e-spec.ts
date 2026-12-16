import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { configureApp } from '../src/setup';
import { resetAutomationRules } from './automation-rules.util';

const PASSWORD = 'Password123!';
type Who = { id: string; cookie: string };

/** Open automation tasks follow the lead to its new owner. */
describe('Lead owner change moves automation tasks (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  let admin: Who;
  let repA: Who;
  let repB: Who;

  async function makeUser(email: string, role: Role = Role.SALES_REP): Promise<Who> {
    const u = await prisma.user.create({ data: { email, name: email.split('@')[0], role, passwordHash: bcrypt.hashSync(PASSWORD, 4) } });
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
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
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
  });

  const get = (path: string, who: Who) => http().get(path).set('Cookie', who.cookie);
  const post = (path: string, who: Who, body: object = {}) => http().post(path).set('Cookie', who.cookie).send(body);
  const patch = (path: string, who: Who, body: object = {}) => http().patch(path).set('Cookie', who.cookie).send(body);
  const newLead = async (who: Who, body: object = {}) => (await post('/api/leads', who, { name: 'Jane Doe', ...body }).expect(201)).body;

  describe('automation tasks follow the lead owner', () => {
    const tasksOf = (leadId: string) => prisma.task.findMany({ where: { leadId }, orderBy: { createdAt: 'asc' } });

    it('an unassigned lead created by an admin gives the admin the First contact task; assigning it moves the task', async () => {
      const lead = await newLead(admin, { ownerId: null });
      let [first] = await tasksOf(lead.id);
      expect(first).toMatchObject({ title: 'First contact: Jane Doe', assigneeId: admin.id, source: 'AUTOMATION' });

      await patch(`/api/leads/${lead.id}`, admin, { ownerId: repA.id }).expect(200);
      [first] = await tasksOf(lead.id);
      expect(first.assigneeId).toBe(repA.id);
      expect(first.createdById).toBeNull();
      // the rep can now see and open it
      expect((await get('/api/tasks', repA).expect(200)).body.data.map((t: any) => t.title)).toContain('First contact: Jane Doe');

      const note = await prisma.notification.findFirstOrThrow({ where: { userId: repA.id, type: 'LEAD_ASSIGNED' } });
      expect(note.title).toBe('Lead assigned to you: Jane Doe');
      expect(note.body).toBe('Includes 1 open task.');
    });

    it('only PENDING automation tasks move: manual, completed and cancelled ones stay', async () => {
      const lead = await newLead(admin, { ownerId: null, status: 'QUALIFIED' }); // First contact + Qualified follow-up
      const manual = (await post('/api/tasks', admin, { title: 'Manual', dueDate: new Date(Date.now() + 86_400_000).toISOString(), leadId: lead.id }).expect(201)).body;
      const [first, followUp] = await tasksOf(lead.id);
      await prisma.task.update({ where: { id: first.id }, data: { status: 'COMPLETED', completedAt: new Date() } });

      await patch(`/api/leads/${lead.id}`, admin, { ownerId: repB.id }).expect(200);
      const byTitle = Object.fromEntries((await tasksOf(lead.id)).map((t) => [t.title.split(':')[0], t.assigneeId]));
      expect(byTitle['Manual']).toBe(admin.id);
      expect(byTitle['First contact']).toBe(admin.id); // completed
      expect(byTitle['Follow up with qualified lead']).toBe(repB.id);
      expect(manual.assigneeId).toBe(admin.id);
      expect(followUp.id).toBeDefined();
      const note = await prisma.notification.findFirstOrThrow({ where: { userId: repB.id, type: 'LEAD_ASSIGNED' } });
      expect(note.body).toBe('Includes 1 open task.');
    });

    it('moves again on a later reassignment and uses a plural in the notification', async () => {
      const lead = await newLead(admin, { ownerId: repA.id, status: 'QUALIFIED' }); // two tasks for repA
      await patch(`/api/leads/${lead.id}`, admin, { ownerId: repB.id }).expect(200);
      expect((await tasksOf(lead.id)).every((t) => t.assigneeId === repB.id)).toBe(true);
      const note = await prisma.notification.findFirstOrThrow({ where: { userId: repB.id, type: 'LEAD_ASSIGNED' } });
      expect(note.body).toBe('Includes 2 open tasks.');
    });

    it('no body when nothing moved; unassigning leaves the tasks where they are; an unchanged owner moves nothing', async () => {
      const lead = await newLead(admin, { ownerId: null });
      await prisma.task.deleteMany({ where: { leadId: lead.id } });
      await patch(`/api/leads/${lead.id}`, admin, { ownerId: repA.id }).expect(200);
      expect((await prisma.notification.findFirstOrThrow({ where: { userId: repA.id, type: 'LEAD_ASSIGNED' } })).body).toBeNull();

      const other = await newLead(admin, { ownerId: repA.id });
      await patch(`/api/leads/${other.id}`, admin, { ownerId: null }).expect(200);
      expect((await tasksOf(other.id))[0].assigneeId).toBe(repA.id);
      await patch(`/api/leads/${other.id}`, admin, { notes: 'x' }).expect(200);
      expect((await tasksOf(other.id))[0].assigneeId).toBe(repA.id);
    });

    it('only touches the reassigned lead', async () => {
      const lead = await newLead(admin, { ownerId: null });
      const bystander = await newLead(admin, { ownerId: null, name: 'Other' });
      await patch(`/api/leads/${lead.id}`, admin, { ownerId: repA.id }).expect(200);
      expect((await tasksOf(bystander.id))[0].assigneeId).toBe(admin.id);
      expect((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).ownerId).toBe(repA.id);
    });
  });
});
