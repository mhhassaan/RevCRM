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
const daysAgo = (d: number) => new Date(Date.now() - d * DAY);
const daysFromNow = (d: number) => new Date(Date.now() + d * DAY);

type Who = { id: string; cookie: string };

describe('Lead score and next follow-up (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  let admin: Who;
  let rep: Who;
  let other: Who;

  async function makeUser(email: string, role: Role = Role.SALES_REP): Promise<Who> {
    const u = await prisma.user.create({
      data: { email, name: email.split('@')[0], role, passwordHash: bcrypt.hashSync(PASSWORD, 4) },
    });
    const res = await http().post('/api/auth/login').send({ email, password: PASSWORD });
    return { id: u.id, cookie: (res.headers['set-cookie'] as unknown as string[])[0].split(';')[0] };
  }

  async function wipe() {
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
    await wipe();
    await app.close();
  });
  beforeEach(async () => {
    await wipe();
    admin = await makeUser('admin@test.local', Role.ADMIN);
    rep = await makeUser('rep@test.local');
    other = await makeUser('other@test.local');
  });

  const get = (path: string, who: Who) => http().get(path).set('Cookie', who.cookie);
  const mkTask = (leadId: string, title: string, dueDate: Date, status: 'PENDING' | 'COMPLETED' = 'PENDING') =>
    prisma.task.create({ data: { title, dueDate, status, leadId, assigneeId: rep.id } });

  it('detail: score with factors, and the earliest pending task as nextFollowUp', async () => {
    const lead = await prisma.lead.create({
      data: { name: 'Scored', ownerId: rep.id, status: 'QUALIFIED', priority: 'HIGH', source: 'REFERRAL', createdAt: daysAgo(3) },
    });
    await prisma.activity.createMany({
      data: [1, 2, 3].map((d) => ({ body: `n${d}`, leadId: lead.id, authorId: rep.id, createdAt: daysAgo(d) })),
    });
    await prisma.deal.create({ data: { title: 'Big', value: 54000, stage: 'PROPOSAL', leadId: lead.id, ownerId: rep.id } });
    await prisma.deal.create({ data: { title: 'Lost one', value: 99999, stage: 'LOST', leadId: lead.id, ownerId: rep.id, closedAt: new Date() } });
    await mkTask(lead.id, 'Late call', daysAgo(2));
    await mkTask(lead.id, 'Later', daysFromNow(3));
    await mkTask(lead.id, 'Done already', daysAgo(5), 'COMPLETED');

    const res = await get(`/api/leads/${lead.id}`, rep).expect(200);
    expect(res.body.score.factors).toEqual([
      { label: 'Status Qualified', points: 30 },
      { label: 'High priority', points: 15 },
      { label: 'Referral source', points: 10 },
      { label: '3 activities in the last 14 days', points: 12 },
      { label: 'Open deal worth $54,000', points: 15 },
      { label: '1 overdue task', points: -5 },
    ]);
    expect(res.body.score).toMatchObject({ score: 77, band: 'HOT' });
    expect(res.body.nextFollowUp).toMatchObject({ title: 'Late call', isOverdue: true, taskId: expect.any(String) });
    expect(res.body.nextFollowUp.dueDate).toBeDefined();
  });

  it('detail: no pending task gives null; a lost lead scores 0', async () => {
    const lead = await prisma.lead.create({ data: { name: 'Gone', ownerId: rep.id, status: 'LOST' } });
    await mkTask(lead.id, 'Done', daysFromNow(1), 'COMPLETED');
    const res = await get(`/api/leads/${lead.id}`, rep).expect(200);
    expect(res.body.nextFollowUp).toBeNull();
    expect(res.body.score).toEqual({ score: 0, band: 'COLD', factors: [{ label: 'Lead is lost', points: 0 }] });
  });

  it('list rows carry score { value, band } and nextFollowUp, matching the detail', async () => {
    const hot = await prisma.lead.create({ data: { name: 'Hot', ownerId: rep.id, status: 'CONVERTED', priority: 'HIGH', source: 'REFERRAL' } });
    await prisma.deal.create({ data: { title: 'D', value: 30000, stage: 'NEGOTIATION', leadId: hot.id, ownerId: rep.id } });
    await mkTask(hot.id, 'Soon', daysFromNow(2));
    const cold = await prisma.lead.create({ data: { name: 'Cold', ownerId: rep.id, createdAt: daysAgo(60) } });
    const res = await get('/api/leads?sortBy=name&sortOrder=asc', rep).expect(200);
    const byName = Object.fromEntries(res.body.data.map((r: { name: string }) => [r.name, r]));
    expect(byName.Hot.score).toEqual({ value: 35 + 15 + 10 + 15, band: 'HOT' });
    expect(byName.Hot.nextFollowUp).toMatchObject({ title: 'Soon', isOverdue: false });
    expect(byName.Cold.score.band).toBe('COLD');
    expect(byName.Cold.nextFollowUp).toBeNull();
    // internal signal fields must not leak
    expect(byName.Hot._count).toBeUndefined();
    expect(byName.Hot.tasks).toBeUndefined();
    const detail = await get(`/api/leads/${hot.id}`, rep).expect(200);
    expect(detail.body.score.score).toBe(byName.Hot.score.value);
    expect(cold.id).toBeDefined();
  });

  it('inactive for 30+ days costs 10 points, a recent activity avoids it', async () => {
    const stale = await prisma.lead.create({ data: { name: 'Stale', ownerId: rep.id, createdAt: daysAgo(40) } });
    const fresh = await prisma.lead.create({ data: { name: 'Fresh', ownerId: rep.id, createdAt: daysAgo(40) } });
    await prisma.activity.create({ data: { body: 'hi', leadId: fresh.id, authorId: rep.id, createdAt: daysAgo(20) } });
    const s = await get(`/api/leads/${stale.id}`, rep).expect(200);
    const f = await get(`/api/leads/${fresh.id}`, rep).expect(200);
    expect(s.body.score.factors.map((x: { label: string }) => x.label)).toContain('No activity for 30+ days');
    expect(f.body.score.factors.map((x: { label: string }) => x.label)).not.toContain('No activity for 30+ days');
  });

  describe('followUp filter', () => {
    let over: { id: string }; let week: { id: string }; let later: { id: string }; let none: { id: string };
    beforeEach(async () => {
      [over, week, later, none] = await Promise.all(['Over', 'Week', 'Later', 'None'].map((name) => prisma.lead.create({ data: { name, ownerId: rep.id } })));
      await mkTask(over.id, 't', daysAgo(1));
      await mkTask(week.id, 't', daysFromNow(3));
      await mkTask(later.id, 't', daysFromNow(20));
      await mkTask(none.id, 'done', daysAgo(1), 'COMPLETED'); // completed tasks do not count
    });
    const names = async (q: string, who: Who = rep) =>
      ((await get(`/api/leads?${q}&pageSize=50`, who).expect(200)).body.data as { name: string }[]).map((l) => l.name).sort();

    it('overdue', async () => expect(await names('followUp=overdue')).toEqual(['Over']));
    it('due_week', async () => expect(await names('followUp=due_week')).toEqual(['Week']));
    it('none', async () => expect(await names('followUp=none')).toEqual(['None']));
    it('rejects an unknown value', async () => { await get('/api/leads?followUp=soon', rep).expect(400); });
    it('does not leak other reps leads', async () => expect(await names('followUp=overdue', other)).toEqual([]));

    it('the CSV export honours it and has the Next follow-up column', async () => {
      const res = await get('/api/leads/export?followUp=overdue', rep).expect(200);
      const rows = (res.text as string).replace(/^﻿/, '').split('\r\n').filter(Boolean);
      expect(rows[0]).toContain('Next follow-up');
      expect(rows).toHaveLength(2);
      expect(rows[1]).toContain('Over');
      expect(rows[1]).toMatch(/\d{4}-\d{2}-\d{2} t,/);
    });
  });

  it('a rep cannot read another rep lead (404), and 401 without a session', async () => {
    const lead = await prisma.lead.create({ data: { name: 'Mine', ownerId: rep.id } });
    await get(`/api/leads/${lead.id}`, other).expect(404);
    await http().get(`/api/leads/${lead.id}`).expect(401);
    await get(`/api/leads/${lead.id}`, admin).expect(200);
  });
});
