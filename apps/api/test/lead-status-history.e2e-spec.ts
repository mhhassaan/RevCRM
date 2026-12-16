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

/** Lead status history. */
describe('Lead status history (e2e)', () => {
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
  const history = (leadId: string) => prisma.leadStatusHistory.findMany({ where: { leadId }, orderBy: [{ changedAt: 'asc' }, { id: 'asc' }] });

  describe('LeadStatusHistory', () => {
    it('is written on create (from = null) and on every real status change, by the actor', async () => {
      const lead = await newLead(repA);
      expect(await history(lead.id)).toMatchObject([{ fromStatus: null, toStatus: 'NEW', changedById: repA.id }]);

      await patch(`/api/leads/${lead.id}`, repA, { status: 'CONTACTED' }).expect(200);
      await patch(`/api/leads/${lead.id}`, admin, { status: 'QUALIFIED' }).expect(200);
      await patch(`/api/leads/${lead.id}`, repA, { status: 'QUALIFIED', notes: 'same status' }).expect(200); // not a change
      await patch(`/api/leads/${lead.id}`, repA, { name: 'Renamed' }).expect(200); // not a change

      expect((await history(lead.id)).map((h) => [h.fromStatus, h.toStatus, h.changedById])).toEqual([
        [null, 'NEW', repA.id], ['NEW', 'CONTACTED', repA.id], ['CONTACTED', 'QUALIFIED', admin.id],
      ]);
    });

    it('a lead created as Qualified starts with a null -> QUALIFIED row', async () => {
      const lead = await newLead(repA, { status: 'QUALIFIED' });
      expect(await history(lead.id)).toMatchObject([{ fromStatus: null, toStatus: 'QUALIFIED' }]);
    });

    it('the detail returns it newest first with the author name; another rep gets 404', async () => {
      const lead = await newLead(repA);
      await patch(`/api/leads/${lead.id}`, repA, { status: 'CONTACTED' }).expect(200);
      await patch(`/api/leads/${lead.id}`, admin, { status: 'LOST' }).expect(200);
      const res = await get(`/api/leads/${lead.id}`, repA).expect(200);
      expect(res.body.statusHistory.map((h: any) => [h.fromStatus, h.toStatus, h.changedBy?.name])).toEqual([
        ['CONTACTED', 'LOST', 'admin'], ['NEW', 'CONTACTED', 'repa'], [null, 'NEW', 'repa'],
      ]);
      expect(res.body.statusHistory[0]).toEqual(expect.objectContaining({ id: expect.any(String), changedAt: expect.any(String) }));
      await get(`/api/leads/${lead.id}`, repB).expect(404);
    });

    it('does not count as activity: the lead score and the activity list ignore it', async () => {
      const lead = await newLead(repA);
      const before = (await get(`/api/leads/${lead.id}`, repA).expect(200)).body;
      await patch(`/api/leads/${lead.id}`, repA, { status: 'NEW', priority: 'MEDIUM' }).expect(200);
      await patch(`/api/leads/${lead.id}`, repA, { status: 'CONTACTED' }).expect(200);
      const after = (await get(`/api/leads/${lead.id}`, repA).expect(200)).body;
      expect(after.activities).toHaveLength(0);
      expect(after.score.factors.filter((f: any) => /activit/i.test(f.label))).toEqual(before.score.factors.filter((f: any) => /activit/i.test(f.label)));
    });

    it('CSV import writes the creation row for every imported lead', async () => {
      const res = await post('/api/leads/import', repA, { csv: 'Name,Status\nOne,Qualified\nTwo,\n', dryRun: false }).expect(200);
      expect(res.body.imported).toBe(2);
      const leads = await prisma.lead.findMany({ orderBy: { name: 'asc' } });
      expect((await history(leads[0].id))).toMatchObject([{ fromStatus: null, toStatus: 'QUALIFIED', changedById: repA.id }]);
      expect((await history(leads[1].id))).toMatchObject([{ fromStatus: null, toStatus: 'NEW', changedById: repA.id }]);
    });

    it('winning a deal records Won -> Converted by the actor', async () => {
      const lead = await newLead(repA);
      const deal = (await post('/api/deals', repA, { title: 'D', value: 10, leadId: lead.id }).expect(201)).body;
      await patch(`/api/deals/${deal.id}/stage`, admin, { stage: 'WON' }).expect(200);
      expect((await history(lead.id)).map((h) => [h.fromStatus, h.toStatus, h.changedById])).toEqual([
        [null, 'NEW', repA.id], ['NEW', 'CONVERTED', admin.id],
      ]);
      expect((await get(`/api/leads/${lead.id}`, repA).expect(200)).body.statusHistory[0]).toMatchObject({ toStatus: 'CONVERTED', changedBy: { name: 'admin' } });
    });
  });
});
