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
    await prisma.leadStatusHistory.deleteMany();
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
  describe('GET /dashboard/trends', () => {
    const trends = (qs: string, who: Who) => http().get(`/api/dashboard/trends${qs}`).set('Cookie', who.cookie);
    const sum = (points: any[], k: string) => points.reduce((a, p) => a + p[k], 0);

    it('requires authentication', async () => {
      await http().get('/api/dashboard/trends').expect(401);
    });

    it('default range: 30 daily buckets, zero-filled, in order', async () => {
      const { body } = await trends('', admin).expect(200);
      expect(body.bucket).toBe('day');
      expect(body.points).toHaveLength(30);
      expect(body.points[0]).toMatchObject({ start: day(29), end: day(29) });
      expect(body.points[29]).toMatchObject({ start: day(0), end: day(0) });
      const at = (d: number) => body.points.find((p: any) => p.start === day(d));
      expect(at(5)).toMatchObject({ wonCount: 1, wonValue: 4000, lostCount: 0 });
      expect(at(10)).toMatchObject({ wonCount: 1, wonValue: 250.25 });
      expect(at(3)).toMatchObject({ wonCount: 0, wonValue: 0, lostCount: 1 });
      expect(at(20)).toEqual({ start: day(20), end: day(20), newLeads: 0, wonCount: 0, wonValue: 0, lostCount: 0 });
      expect(at(0).newLeads).toBe(5); // 5 non-archived leads created now (incl. the unowned one)
    });

    it('totals match the dashboard summary for the same filters', async () => {
      for (const qs of ['', `?from=${day(120)}&to=${day(0)}`, `?from=${day(400)}&to=${day(0)}`, `?ownerId=${repB.id}`, `?from=${day(4)}&to=${day(0)}`]) {
        const s = (await get(qs, admin).expect(200)).body;
        const t = (await trends(qs, admin).expect(200)).body;
        expect(sum(t.points, 'wonValue')).toBeCloseTo(s.deals.wonValue, 2);
        expect(sum(t.points, 'wonCount')).toBe(s.deals.wonCount);
        expect(sum(t.points, 'lostCount')).toBe(s.deals.lostCount);
        expect(sum(t.points, 'newLeads')).toBe(s.leads.newInRange);
      }
    });

    it('uses weekly buckets for a 90 day range and monthly beyond 26 weeks', async () => {
      const week = (await trends(`?from=${day(89)}&to=${day(0)}`, admin).expect(200)).body;
      expect(week.bucket).toBe('week');
      expect(week.points.length).toBeGreaterThanOrEqual(13);
      expect(week.points.length).toBeLessThanOrEqual(14);
      expect(week.points[0].start).toBe(day(89));
      expect(week.points.at(-1).end).toBe(day(0));
      const month = (await trends(`?from=${day(400)}&to=${day(0)}`, admin).expect(200)).body;
      expect(month.bucket).toBe('month');
      expect(month.points.length).toBeGreaterThanOrEqual(13);
      expect(sum(month.points, 'wonValue')).toBeCloseTo(4950.25, 2);
    });

    it('admin can filter by rep; unknown rep is 400', async () => {
      const { body } = await trends(`?ownerId=${repB.id}`, admin).expect(200);
      expect(sum(body.points, 'wonValue')).toBe(250.25);
      expect(sum(body.points, 'newLeads')).toBe(1);
      await trends('?ownerId=00000000-0000-4000-8000-000000000000', admin).expect(400);
      await trends('?ownerId=not-a-uuid', admin).expect(400);
    });

    it('rep sees only their own numbers; a foreign ownerId is ignored', async () => {
      for (const qs of ['', `?ownerId=${repB.id}`]) {
        const { body } = await trends(qs, repA).expect(200);
        expect(sum(body.points, 'wonValue')).toBe(4000);
        expect(sum(body.points, 'wonCount')).toBe(1);
        expect(sum(body.points, 'lostCount')).toBe(1);
        expect(sum(body.points, 'newLeads')).toBe(3); // archived lead excluded
      }
    });

    it('validates dates like the summary', async () => {
      for (const qs of ['?from=nope', '?to=2025-02-30', '?from=2025-6-1', `?from=${day(0)}&to=${day(5)}`, '?from=1900-01-01']) {
        await trends(qs, admin).expect(400);
      }
    });
  });
});
