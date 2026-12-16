import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { addDays, todayIn, zonedDayStartUtc } from '../src/common/utils/timezone';
import { PrismaService } from '../src/prisma/prisma.service';
import { configureApp } from '../src/setup';

const PASSWORD = 'Password123!';
const KHI = 'Asia/Karachi';

type Who = { id: string; cookie: string };

/*
 * The workspace time zone (APP_TIMEZONE) decides which calendar day a timestamp belongs to.
 * Fixed instants around Karachi midnight (UTC+5, so local midnight = 19:00Z the day before):
 *   2026-03-04T21:30Z  = 5 March 02:30 in Karachi (4 March in UTC)
 *   2026-03-05T18:59Z  = 5 March 23:59 in Karachi (5 March in UTC)
 *   2026-03-05T19:00Z  = 6 March 00:00 in Karachi
 */
describe('Workspace time zone (e2e)', () => {
  const saved = process.env.APP_TIMEZONE;
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  let admin: Who, rep: Who;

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
  const summary = (qs = '', who = admin) => http().get(`/api/dashboard/summary${qs}`).set('Cookie', who.cookie);
  const trends = (qs = '', who = admin) => http().get(`/api/dashboard/trends${qs}`).set('Cookie', who.cookie);
  const sum = (points: any[], k: string) => points.reduce((a, p) => a + p[k], 0);

  beforeAll(async () => {
    process.env.APP_TIMEZONE = KHI; // read on every request, no restart needed
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    await wipe();
    admin = await makeUser('admin@test.local', Role.ADMIN);
    rep = await makeUser('rep@test.local');

    const lead = await prisma.lead.create({ data: { name: 'Late night lead', ownerId: rep.id, createdAt: new Date('2026-03-04T21:30:00.000Z') } });
    await prisma.lead.create({ data: { name: 'Last minute of 5 March', ownerId: rep.id, createdAt: new Date('2026-03-05T18:59:00.000Z') } });
    await prisma.lead.create({ data: { name: 'First minute of 6 March', ownerId: rep.id, createdAt: new Date('2026-03-05T19:00:00.000Z') } });
    await prisma.lead.create({ data: { name: 'Mid month', ownerId: rep.id, createdAt: new Date('2026-03-20T10:00:00.000Z') } });
    // Month edge: still 28 February in UTC, already 1 March in Karachi
    await prisma.lead.create({ data: { name: 'Month edge', ownerId: rep.id, createdAt: new Date('2026-02-28T20:00:00.000Z') } }); 

    const deal = (value: number, stage: any, extra: object = {}) =>
      prisma.deal.create({ data: { title: `D-${stage}-${value}`, value, stage, leadId: lead.id, ownerId: rep.id, ...extra } });
    await deal(100, 'WON', { closedAt: new Date('2026-03-04T21:30:00.000Z') });
    await deal(200, 'WON', { closedAt: new Date('2026-03-05T18:59:00.000Z') });
    await deal(400, 'WON', { closedAt: new Date('2026-03-05T19:00:00.000Z') });
    await deal(50, 'LOST', { closedAt: new Date('2026-03-04T21:30:00.000Z') });
    await deal(1, 'NEW_OPPORTUNITY', { expectedCloseDate: new Date('2026-12-31T00:00:00.000Z') });

    // Tasks around the Karachi "today" boundaries (pending, assigned to rep)
    const startToday = zonedDayStartUtc(todayIn(KHI), KHI).getTime();
    const startTomorrow = zonedDayStartUtc(addDays(todayIn(KHI), 1), KHI).getTime();
    const task = (title: string, at: number) =>
      prisma.task.create({ data: { title, dueDate: new Date(at), assigneeId: rep.id, leadId: lead.id, status: 'PENDING' } });
    await task('first ms of today', startToday);
    await task('last ms of today', startTomorrow - 1);
    await task('last ms of yesterday', startToday - 1);
    await task('first ms of tomorrow', startTomorrow);
  });

  afterAll(async () => {
    if (saved === undefined) delete process.env.APP_TIMEZONE;
    else process.env.APP_TIMEZONE = saved;
    await wipe();
    await app.close();
  });

  describe('browser zone (APP_TIMEZONE not set)', () => {
    beforeEach(() => { delete process.env.APP_TIMEZONE; });
    afterEach(() => { process.env.APP_TIMEZONE = KHI; });

    it('days follow the X-Time-Zone header; without it they are UTC days', async () => {
      const day5 = (zone?: string) => {
        const r = summary('?from=2026-03-05&to=2026-03-05');
        return (zone ? r.set('X-Time-Zone', zone) : r).expect(200);
      };
      expect((await day5(KHI)).body.leads.newInRange).toBe(2); // 21:30Z on 4 Mar and 18:59Z (02:30 and 23:59 Karachi time)
      expect((await day5()).body.leads.newInRange).toBe(2); // UTC days: 18:59Z and 19:00Z on 5 Mar
      // The 21:30Z lead is on 4 March in UTC and on 5 March in Karachi
      const d4 = (zone?: string) => {
        const r = summary('?from=2026-03-04&to=2026-03-04');
        return (zone ? r.set('X-Time-Zone', zone) : r).expect(200);
      };
      expect((await d4()).body.leads.newInRange).toBe(1);
      expect((await d4(KHI)).body.leads.newInRange).toBe(0);
    });

    it('an invalid header is ignored (UTC days), and /auth/me reports the source', async () => {
      const bad = await summary('?from=2026-03-04&to=2026-03-04').set('X-Time-Zone', 'Mars/Olympus').expect(200);
      expect(bad.body.leads.newInRange).toBe(1);
      const me = await http().get('/api/auth/me').set('Cookie', rep.cookie).set('X-Time-Zone', 'Asia/Dubai').expect(200);
      expect(me.body).toMatchObject({ timeZone: 'Asia/Dubai', timeZoneSource: 'browser' });
      const none = await http().get('/api/auth/me').set('Cookie', rep.cookie).expect(200);
      expect(none.body).toMatchObject({ timeZone: 'UTC', timeZoneSource: 'default' });
    });

    it('APP_TIMEZONE overrides the header for everyone', async () => {
      process.env.APP_TIMEZONE = KHI;
      const d4 = await summary('?from=2026-03-04&to=2026-03-04').set('X-Time-Zone', 'UTC').expect(200);
      expect(d4.body.leads.newInRange).toBe(0); // Karachi days despite the UTC header
      const me = await http().get('/api/auth/me').set('Cookie', rep.cookie).set('X-Time-Zone', 'UTC').expect(200);
      expect(me.body).toMatchObject({ timeZone: KHI, timeZoneSource: 'workspace' });
    });
  });

  it('GET /auth/me exposes the workspace time zone', async () => {
    const res = await http().get('/api/auth/me').set('Cookie', rep.cookie).expect(200);
    expect(res.body.timeZone).toBe(KHI);
  });

  describe('dashboard summary', () => {
    it('a lead created at 21:30Z on 4 March counts on 5 March, not on 4 March', async () => {
      expect((await summary('?from=2026-03-05&to=2026-03-05')).body.leads.newInRange).toBe(2); // 02:30 and 23:59
      expect((await summary('?from=2026-03-04&to=2026-03-04')).body.leads.newInRange).toBe(0);
      expect((await summary('?from=2026-03-06&to=2026-03-06')).body.leads.newInRange).toBe(1); // 00:00 on the 6th
    });

    it('won / lost deals are bucketed by the local close day', async () => {
      const d5 = (await summary('?from=2026-03-05&to=2026-03-05')).body.deals;
      expect(d5).toMatchObject({ wonCount: 2, wonValue: 300, lostCount: 1 });
      const d6 = (await summary('?from=2026-03-06&to=2026-03-06')).body.deals;
      expect(d6).toMatchObject({ wonCount: 1, wonValue: 400, lostCount: 0 });
      expect((await summary('?from=2026-03-04&to=2026-03-04')).body.deals.wonCount).toBe(0);
    });

    it('"due today" uses the local day: both edges of today count, the neighbours do not', async () => {
      const body = (await summary('')).body;
      expect(body.tasks.dueToday).toBe(2);
      expect(body.tasks.pending).toBe(4);
    });
  });

  describe('dashboard trends', () => {
    it('daily buckets are local days: the 21:30Z lead is on 2026-03-05', async () => {
      const { body } = await trends('?from=2026-03-01&to=2026-03-31').expect(200);
      expect(body.bucket).toBe('day');
      const at = (d: string) => body.points.find((p: any) => p.start === d);
      expect(at('2026-03-04').newLeads).toBe(0);
      expect(at('2026-03-05')).toMatchObject({ newLeads: 2, wonCount: 2, wonValue: 300, lostCount: 1 });
      expect(at('2026-03-06')).toMatchObject({ newLeads: 1, wonCount: 1, wonValue: 400 });
      expect(at('2026-03-01').newLeads).toBe(1); // 28 Feb 20:00Z is 1 March 01:00 in Karachi
    });

    it('trend sums equal the summary totals (day, week and month buckets)', async () => {
      for (const qs of ['?from=2026-03-01&to=2026-03-31', '?from=2026-01-01&to=2026-04-30', '?from=2025-06-01&to=2026-06-30', '?from=2026-03-05&to=2026-03-05']) {
        const s = (await summary(qs).expect(200)).body;
        const t = (await trends(qs).expect(200)).body;
        expect(sum(t.points, 'wonValue')).toBeCloseTo(s.deals.wonValue, 2);
        expect(sum(t.points, 'wonCount')).toBe(s.deals.wonCount);
        expect(sum(t.points, 'lostCount')).toBe(s.deals.lostCount);
        expect(sum(t.points, 'newLeads')).toBe(s.leads.newInRange);
      }
    });
  });

  describe('CSV export', () => {
    const csvOf = async (path: string) => {
      const res = await http().get(path).set('Cookie', admin.cookie).buffer(true).parse((r, cb) => {
        let data = '';
        r.setEncoding('utf8');
        r.on('data', (c) => (data += c));
        r.on('end', () => cb(null, data));
      });
      return res.body as string;
    };

    it('leads: the Created date is the local date', async () => {
      const text = await csvOf('/api/leads/export');
      const row = text.split('\r\n').find((l) => l.startsWith('Late night lead,'))!;
      expect(row.endsWith(',2026-03-05')).toBe(true);
    });

    it('deals: Closed and Created use the local date, the date-only Expected close does not shift', async () => {
      const text = await csvOf('/api/deals/export');
      const won100 = text.split('\r\n').find((l) => l.startsWith('D-WON-100,'))!;
      expect(won100).toContain(',2026-03-05,'); // Closed, local day
      const open = text.split('\r\n').find((l) => l.startsWith('D-NEW_OPPORTUNITY-1,'))!;
      expect(open).toContain(',2026-12-31,');
    });
  });
});
