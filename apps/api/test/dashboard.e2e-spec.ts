import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { configureApp } from '../src/setup';

const PASSWORD = 'Password123!';
const DAY = 86_400_000;
const ago = (d: number) => new Date(Date.now() - d * DAY); // negative = future
const day = (d: number) => ago(d).toISOString().slice(0, 10);

type Who = { id: string; cookie: string };

/*
 * Fixture (all numbers asserted below are derived from it):
 *   repA: leads NEW, NEW, QUALIFIED, + 1 archived NEW (ignored)
 *         deals: open 1000 (NEW_OPPORTUNITY), open 2500.5 (PROPOSAL), WON 4000 closed 5d ago,
 *                WON 700 closed 60d ago (outside default range), LOST closed 3d ago, archived open 9999 (ignored)
 *         tasks: pending overdue (2d ago), pending future, completed 2d ago, cancelled
 *   repB: leads CONTACTED, LOST ; deals: open 500 (NEGOTIATION), WON 250.25 closed 10d ago
 *         tasks: pending overdue, pending overdue
 *   one unowned lead (NEW)
 */
describe('Dashboard (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  let admin: Who, repA: Who, repB: Who;

  async function makeUser(email: string, role: Role = Role.SALES_REP): Promise<Who> {
    const u = await prisma.user.create({ data: { email, name: email.split('@')[0], role, passwordHash: bcrypt.hashSync(PASSWORD, 4) } });
    const res = await http().post('/api/auth/login').send({ email, password: PASSWORD });
    return { id: u.id, cookie: (res.headers['set-cookie'] as unknown as string[])[0].split(';')[0] };
  }
  async function wipe() {
    await prisma.notification.deleteMany();
    await prisma.activity.deleteMany();
    await prisma.task.deleteMany();
    await prisma.dealStageHistory.deleteMany();
    await prisma.deal.deleteMany();
    await prisma.lead.deleteMany();
    await prisma.contact.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
  }
  const get = (qs: string, who: Who) => http().get(`/api/dashboard/summary${qs}`).set('Cookie', who.cookie);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    await wipe();

    admin = await makeUser('admin@test.local', Role.ADMIN);
    repA = await makeUser('repa@test.local');
    repB = await makeUser('repb@test.local');

    const lead = (ownerId: string | null, status: any, extra: object = {}) =>
      prisma.lead.create({ data: { name: `L-${status}`, ownerId, status, ...extra } });
    const a1 = await lead(repA.id, 'NEW');
    await lead(repA.id, 'NEW');
    await lead(repA.id, 'QUALIFIED');
    await lead(repA.id, 'NEW', { archivedAt: new Date() });
    const b1 = await lead(repB.id, 'CONTACTED');
    await lead(repB.id, 'LOST', { createdAt: ago(100) }); // created long before the default range
    await lead(null, 'NEW');

    const deal = (leadId: string, ownerId: string, value: number, stage: any, extra: object = {}) =>
      prisma.deal.create({ data: { title: `D-${stage}-${value}`, value, stage, leadId, ownerId, ...extra } });
    await deal(a1.id, repA.id, 1000, 'NEW_OPPORTUNITY');
    await deal(a1.id, repA.id, 2500.5, 'PROPOSAL');
    await deal(a1.id, repA.id, 4000, 'WON', { closedAt: ago(5) });
    await deal(a1.id, repA.id, 700, 'WON', { closedAt: ago(60) });
    await deal(a1.id, repA.id, 300, 'LOST', { closedAt: ago(3) });
    await deal(a1.id, repA.id, 9999, 'NEGOTIATION', { archivedAt: new Date() });
    await deal(b1.id, repB.id, 500, 'NEGOTIATION');
    await deal(b1.id, repB.id, 250.25, 'WON', { closedAt: ago(10) });

    const task = (assigneeId: string, leadId: string, extra: object) =>
      prisma.task.create({ data: { title: 't', assigneeId, leadId, dueDate: ago(-3), ...extra } });
    await task(repA.id, a1.id, { dueDate: ago(2) }); // pending + overdue
    await task(repA.id, a1.id, { dueDate: ago(-3) }); // pending, future
    await task(repA.id, a1.id, { status: 'COMPLETED', completedAt: ago(2), dueDate: ago(4) });
    await task(repA.id, a1.id, { status: 'CANCELLED' });
    await task(repB.id, b1.id, { dueDate: ago(1) });
    await task(repB.id, b1.id, { dueDate: ago(7) });
  });
  afterAll(async () => {
    await wipe();
    await app.close();
  });

  it('requires authentication', async () => {
    await http().get('/api/dashboard/summary').expect(401);
  });

  it('admin: exact overall numbers for the default range', async () => {
    const { body } = await get('', admin).expect(200);
    expect(body.scope).toBe('all');
    expect(body.range).toEqual({ from: day(29), to: day(0) });
    expect(body.leads).toEqual({
      total: 6, // archived lead excluded
      byStatus: { NEW: 3, CONTACTED: 1, QUALIFIED: 1, CONVERTED: 0, LOST: 1 },
      newInRange: 5, // all except the one created 100 days ago
    });
    expect(body.deals.openCount).toBe(3); // archived 9999 excluded
    expect(body.deals.openValue).toBe(4000.5);
    expect(body.deals.byStage).toEqual([
      { stage: 'NEW_OPPORTUNITY', count: 1, value: 1000 },
      { stage: 'IN_DISCUSSION', count: 0, value: 0 },
      { stage: 'PROPOSAL', count: 1, value: 2500.5 },
      { stage: 'NEGOTIATION', count: 1, value: 500 },
    ]);
    expect(body.deals).toMatchObject({ wonCount: 2, wonValue: 4250.25, lostCount: 1 });
    expect(body.deals.winRate).toBeCloseTo(2 / 3);
    expect(body.tasks).toMatchObject({ pending: 4, overdue: 3, completedInRange: 1 });

    const row = (id: string | null) => body.reps.find((r: any) => r.userId === id);
    expect(row(repA.id)).toMatchObject({ leads: 3, openDeals: 2, openValue: 3500.5, wonValue: 4000, pendingTasks: 2, overdueTasks: 1 });
    expect(row(repB.id)).toMatchObject({ leads: 2, openDeals: 1, openValue: 500, wonValue: 250.25, pendingTasks: 2, overdueTasks: 2 });
    expect(row(null)).toMatchObject({ name: 'Unassigned', leads: 1 });
    expect(body.reps.find((r: any) => r.userId === admin.id)).toBeUndefined(); // admins are not reps
  });

  it('the date range moves won value in and out', async () => {
    // Wide range includes the 60-day-old deal
    const wide = (await get(`?from=${day(120)}&to=${day(0)}`, admin).expect(200)).body;
    expect(wide.deals).toMatchObject({ wonCount: 3, wonValue: 4950.25 });
    expect(wide.leads.newInRange).toBe(6);
    expect(wide.leads.total).toBe(6); // snapshot does not move
    expect(wide.deals.openValue).toBe(4000.5); // snapshot does not move

    // Narrow range (last 4 days) holds only the LOST deal, no wins
    const narrow = (await get(`?from=${day(4)}&to=${day(0)}`, admin).expect(200)).body;
    expect(narrow.deals).toMatchObject({ wonCount: 0, wonValue: 0, lostCount: 1, winRate: 0 });

    // Empty range => win rate null
    const none = (await get(`?from=${day(200)}&to=${day(190)}`, admin).expect(200)).body;
    expect(none.deals).toMatchObject({ wonCount: 0, lostCount: 0, winRate: null });
  });

  it('`to` is inclusive through the end of the day', async () => {
    const closed = ago(10).toISOString().slice(0, 10);
    const one = (await get(`?from=${closed}&to=${closed}`, admin).expect(200)).body;
    expect(one.deals.wonValue).toBe(250.25); // closed 10 days ago at the current time of day
  });

  it('admin can filter by one rep with ownerId', async () => {
    const { body } = await get(`?ownerId=${repB.id}`, admin).expect(200);
    expect(body.scope).toBe('owner');
    expect(body.leads.total).toBe(2);
    expect(body.deals).toMatchObject({ openValue: 500, wonValue: 250.25 });
    expect(body.tasks).toMatchObject({ pending: 2, overdue: 2 });
    expect(body.reps).toHaveLength(1);
    await get('?ownerId=00000000-0000-4000-8000-000000000000', admin).expect(400);
    await get('?ownerId=not-a-uuid', admin).expect(400);
  });

  it('rep sees only their own numbers; a foreign ownerId is ignored', async () => {
    const expected = async (qs: string) => {
      const { body } = await get(qs, repA).expect(200);
      expect(body.scope).toBe('personal');
      expect(body.ownerId).toBe(repA.id);
      expect(body.leads).toMatchObject({ total: 3, byStatus: { NEW: 2, QUALIFIED: 1, CONTACTED: 0 } });
      expect(body.deals).toMatchObject({ openCount: 2, openValue: 3500.5, wonCount: 1, wonValue: 4000, lostCount: 1 });
      expect(body.tasks).toMatchObject({ pending: 2, overdue: 1, completedInRange: 1 });
      expect(body.reps).toHaveLength(1);
      expect(body.reps[0]).toMatchObject({ userId: repA.id, leads: 3, openValue: 3500.5 });
    };
    await expected('');
    await expected(`?ownerId=${repB.id}`);
  });

  it('validates dates: invalid values and from > to are 400', async () => {
    for (const qs of ['?from=nope', '?to=2025-02-30', '?from=2025-6-1', `?from=${day(0)}&to=${day(5)}`]) {
      await get(qs, admin).expect(400);
    }
  });
});
