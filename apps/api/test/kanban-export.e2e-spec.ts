import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DealStage, Role } from '@prisma/client';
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

/** Splits CSV text (no embedded quotes/newlines in these fixtures except where noted) into lines. */
const lines = (csv: string) => csv.replace(/^﻿/, '').split('\r\n').filter((l) => l !== '');

describe('Deals board + CSV export (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  let admin: Who;
  let repA: Who;
  let repB: Who;
  let leadA: { id: string };
  let leadB: { id: string };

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
    await wipe();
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

  const get = (path: string, who?: Who) => {
    const r = http().get(path);
    return who ? r.set('Cookie', who.cookie) : r;
  };
  const mkDeal = (who: Who, leadId: string, stage: DealStage, value: number, extra: Record<string, unknown> = {}) =>
    prisma.deal.create({
      data: {
        title: `Deal ${stage} ${value}`, value, stage, leadId, ownerId: who.id,
        closedAt: stage === 'WON' || stage === 'LOST' ? new Date() : null, ...extra,
      },
    });

  // ------------------------------------------------------------------ board
  describe('GET /api/deals/board', () => {
    it('returns 6 columns in pipeline order, even when empty', async () => {
      const res = await get('/api/deals/board', admin).expect(200);
      expect(res.body.columns.map((c: { stage: string }) => c.stage)).toEqual([
        'NEW_OPPORTUNITY', 'IN_DISCUSSION', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST',
      ]);
      expect(res.body.columns.every((c: { count: number; totalValue: number }) => c.count === 0 && c.totalValue === 0)).toBe(true);
    });

    it('requires authentication', async () => {
      await get('/api/deals/board').expect(401);
    });

    it('counts, totals and card fields are correct', async () => {
      await mkDeal(repA, leadA.id, 'NEW_OPPORTUNITY', 100.5);
      await mkDeal(repA, leadA.id, 'NEW_OPPORTUNITY', 200);
      await mkDeal(repB, leadB.id, 'PROPOSAL', 5000, { expectedCloseDate: daysFromNow(10) });
      await mkDeal(repA, leadA.id, 'WON', 750);
      const res = await get('/api/deals/board', admin).expect(200);
      const col = (s: string) => res.body.columns.find((c: { stage: string }) => c.stage === s);
      expect(col('NEW_OPPORTUNITY')).toMatchObject({ count: 2, totalValue: 300.5 });
      expect(col('NEW_OPPORTUNITY').deals).toHaveLength(2);
      expect(col('PROPOSAL')).toMatchObject({ count: 1, totalValue: 5000 });
      expect(col('WON')).toMatchObject({ count: 1, totalValue: 750 });
      expect(col('LOST')).toMatchObject({ count: 0, totalValue: 0, deals: [] });
      const card = col('PROPOSAL').deals[0];
      expect(Object.keys(card).sort()).toEqual(
        ['closedAt', 'company', 'expectedCloseDate', 'id', 'lead', 'owner', 'stage', 'title', 'value'],
      );
      expect(card).toMatchObject({ value: 5000, stage: 'PROPOSAL', lead: { name: 'Lead B' }, company: null, owner: { id: repB.id } });
    });

    it('a rep only sees their own deals (ownerId param ignored); admin can filter by owner', async () => {
      await mkDeal(repA, leadA.id, 'NEW_OPPORTUNITY', 100);
      await mkDeal(repB, leadB.id, 'NEW_OPPORTUNITY', 900);
      const rep = await get(`/api/deals/board?ownerId=${repB.id}`, repA).expect(200);
      expect(rep.body.columns[0]).toMatchObject({ count: 1, totalValue: 100 });
      expect(rep.body.columns[0].deals[0].owner.id).toBe(repA.id);
      const adm = await get(`/api/deals/board?ownerId=${repB.id}`, admin).expect(200);
      expect(adm.body.columns[0]).toMatchObject({ count: 1, totalValue: 900 });
      const all = await get('/api/deals/board', admin).expect(200);
      expect(all.body.columns[0]).toMatchObject({ count: 2, totalValue: 1000 });
    });

    it('search filters by title', async () => {
      await mkDeal(repA, leadA.id, 'PROPOSAL', 10, { title: 'Alpha rollout' });
      await mkDeal(repA, leadA.id, 'PROPOSAL', 20, { title: 'Beta pilot' });
      const res = await get('/api/deals/board?search=alpha', admin).expect(200);
      expect(res.body.columns[2]).toMatchObject({ count: 1, totalValue: 10 });
    });

    it('WON/LOST columns only include deals closed in the last 90 days', async () => {
      await mkDeal(repA, leadA.id, 'WON', 100, { closedAt: daysAgo(10), title: 'recent won' });
      await mkDeal(repA, leadA.id, 'WON', 400, { closedAt: daysAgo(120), title: 'old won' });
      await mkDeal(repA, leadA.id, 'LOST', 50, { closedAt: daysAgo(91), title: 'old lost' });
      await mkDeal(repA, leadA.id, 'LOST', 60, { closedAt: daysAgo(5), title: 'recent lost' });
      const res = await get('/api/deals/board', admin).expect(200);
      const won = res.body.columns[4];
      const lost = res.body.columns[5];
      expect(won).toMatchObject({ count: 1, totalValue: 100 });
      expect(won.deals.map((d: { title: string }) => d.title)).toEqual(['recent won']);
      expect(lost).toMatchObject({ count: 1, totalValue: 60 });
      expect(lost.deals.map((d: { title: string }) => d.title)).toEqual(['recent lost']);
    });

    it('excludes archived deals from cards, counts and totals', async () => {
      await mkDeal(repA, leadA.id, 'NEGOTIATION', 100);
      await mkDeal(repA, leadA.id, 'NEGOTIATION', 999, { archivedAt: new Date() });
      await mkDeal(repA, leadA.id, 'WON', 888, { archivedAt: new Date() });
      const res = await get('/api/deals/board?includeArchived=true', admin);
      expect(res.status).toBe(400); // not supported
      const ok = await get('/api/deals/board', admin).expect(200);
      expect(ok.body.columns[3]).toMatchObject({ count: 1, totalValue: 100 });
      expect(ok.body.columns[4]).toMatchObject({ count: 0, totalValue: 0 });
    });

    it('caps cards (50 open / 20 closed) but count and total cover the whole column; newest first', async () => {
      await prisma.deal.createMany({
        data: Array.from({ length: 55 }, (_, i) => ({
          title: `Open ${i}`, value: 10, stage: DealStage.PROPOSAL, leadId: leadA.id, ownerId: repA.id,
          updatedAt: daysAgo(i + 1),
        })),
      });
      await prisma.deal.createMany({
        data: Array.from({ length: 25 }, (_, i) => ({
          title: `Won ${i}`, value: 1, stage: DealStage.WON, leadId: leadA.id, ownerId: repA.id,
          closedAt: daysAgo(i + 1),
        })),
      });
      const res = await get('/api/deals/board', admin).expect(200);
      const proposal = res.body.columns[2];
      expect(proposal).toMatchObject({ count: 55, totalValue: 550 });
      expect(proposal.deals).toHaveLength(50);
      expect(proposal.deals[0].title).toBe('Open 0'); // most recently updated first
      const won = res.body.columns[4];
      expect(won).toMatchObject({ count: 25, totalValue: 25 });
      expect(won.deals).toHaveLength(20);
      expect(won.deals[0].title).toBe('Won 0'); // most recently closed first
    });

    it('moving a deal via PATCH /deals/:id/stage is reflected on the board (history + closedAt reused)', async () => {
      const deal = await mkDeal(repA, leadA.id, 'NEW_OPPORTUNITY', 300);
      await http().patch(`/api/deals/${deal.id}/stage`).set('Cookie', repA.cookie).send({ stage: 'WON', note: 'signed' }).expect(200);
      const res = await get('/api/deals/board', repA).expect(200);
      expect(res.body.columns[0]).toMatchObject({ count: 0, totalValue: 0 });
      expect(res.body.columns[4]).toMatchObject({ count: 1, totalValue: 300 });
      expect(res.body.columns[4].deals[0].closedAt).not.toBeNull();
      expect(await prisma.dealStageHistory.count({ where: { dealId: deal.id } })).toBe(1);
    });

    it('rejects unknown query params', async () => {
      await get('/api/deals/board?stage=WON', admin).expect(400);
    });
  });

  // ------------------------------------------------------------------ export
  describe('CSV export', () => {
    const csvOf = async (path: string, who: Who) => {
      const res = await get(path, who).buffer(true).parse((r, cb) => {
        let data = '';
        r.setEncoding('utf8');
        r.on('data', (c) => (data += c));
        r.on('end', () => cb(null, data));
      });
      return { res, text: res.body as string };
    };

    it('leads: headers, BOM, CRLF, header row, readable values, row count equals list total', async () => {
      await prisma.lead.createMany({
        data: [
          { name: 'Zoë, "Z" Ünal', ownerId: repA.id, source: 'SOCIAL_MEDIA', status: 'QUALIFIED', priority: 'HIGH', email: 'z@x.com', notes: 'line1\nline2' },
          { name: 'Plain', ownerId: repA.id },
        ],
      });
      const { res, text } = await csvOf('/api/leads/export', admin);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
      expect(res.headers['content-disposition']).toMatch(/^attachment; filename="revcrm-leads-\d{4}-\d{2}-\d{2}\.csv"$/);
      expect(res.headers['x-export-truncated']).toBe('false');
      expect(text.charCodeAt(0)).toBe(0xfeff);
      expect(text.endsWith('\r\n')).toBe(true);
      const rows = lines(text);
      expect(rows[0]).toBe('Name,Email,Phone,Company,Source,Status,Priority,Owner,Notes,Archived,Next follow-up,Created');
      const list = await get('/api/leads', admin).expect(200);
      // records end with CRLF (the embedded newline in Notes is a bare LF): header + one per listed lead
      expect(text.split('\r\n').length - 1).toBe(1 + list.body.meta.total);
      expect(text).toContain('"Zoë, ""Z"" Ünal"');
      expect(text).toContain('Social media,Qualified,High,repa');
      expect(text).toContain('"line1\nline2"');
      expect(text).toMatch(/,\d{4}-\d{2}-\d{2}\r\n/);
    });

    it('leads: data row count equals the filtered list total', async () => {
      await prisma.lead.createMany({
        data: [
          { name: 'Q1', ownerId: repA.id, status: 'QUALIFIED' },
          { name: 'Q2', ownerId: repB.id, status: 'QUALIFIED' },
          { name: 'N1', ownerId: repB.id, status: 'NEW' },
        ],
      });
      const list = await get('/api/leads?status=QUALIFIED&pageSize=100', admin).expect(200);
      const { text } = await csvOf('/api/leads/export?status=QUALIFIED', admin);
      expect(list.body.meta.total).toBe(2);
      expect(lines(text)).toHaveLength(1 + list.body.meta.total);
      expect(text).toContain('Q1');
      expect(text).toContain('Q2');
      expect(text).not.toContain('N1');
      const search = await csvOf('/api/leads/export?search=q2', admin);
      expect(lines(search.text)).toHaveLength(2);
    });

    it('leads: a rep exports only their own leads (owner filter ignored)', async () => {
      const { text } = await csvOf(`/api/leads/export?ownerId=${repB.id}`, repA);
      expect(text).toContain('Lead A');
      expect(text).not.toContain('Lead B');
    });

    it('leads: archived rows only with includeArchived; sort is honored', async () => {
      await prisma.lead.create({ data: { name: 'Archived one', ownerId: repA.id, archivedAt: new Date() } });
      expect((await csvOf('/api/leads/export', admin)).text).not.toContain('Archived one');
      expect((await csvOf('/api/leads/export?includeArchived=true', admin)).text).toContain('Archived one');
      const asc = lines((await csvOf('/api/leads/export?sortBy=name&sortOrder=asc', admin)).text);
      expect(asc[1].startsWith('Archived') || asc[1].startsWith('Lead A')).toBe(true);
      const desc = lines((await csvOf('/api/leads/export?sortBy=name&sortOrder=desc', admin)).text);
      expect(desc[1].startsWith('Lead B')).toBe(true);
    });

    it('prefixes formula-looking cells with a single quote', async () => {
      await prisma.lead.createMany({
        data: ['=1+1', '+SUM(A1)', '-2+3', '@cmd'].map((name) => ({ name, ownerId: repA.id })),
      });
      const { text } = await csvOf('/api/leads/export', admin);
      for (const n of ['=1+1', '+SUM(A1)', '-2+3', '@cmd']) {
        expect(text).toContain(`\r\n'${n},`);
      }
      expect(text).not.toMatch(/\r\n[=+\-@]/);
    });

    it('rejects paging params and bad filter values; requires authentication', async () => {
      await get('/api/leads/export?page=2', admin).expect(400);
      await get('/api/leads/export?status=NOPE', admin).expect(400);
      await get('/api/leads/export').expect(401);
      for (const p of ['deals', 'tasks', 'contacts', 'companies']) await get(`/api/${p}/export`).expect(401);
    });

    it('deals: reps only their own, stage filter, money with 2 decimals, labels', async () => {
      await mkDeal(repA, leadA.id, 'PROPOSAL', 1250.5, { title: 'Mine', expectedCloseDate: new Date('2026-12-31T00:00:00Z') });
      await mkDeal(repB, leadB.id, 'PROPOSAL', 99, { title: 'Theirs' });
      await mkDeal(repA, leadA.id, 'WON', 10, { title: 'Won one' });
      const { res, text } = await csvOf('/api/deals/export', repA);
      expect(res.headers['content-disposition']).toContain('revcrm-deals-');
      expect(lines(text)[0]).toBe('Title,Lead,Company,Stage,Value,Expected close,Closed,Owner,Archived,Created');
      expect(text).toContain('Mine,Lead A,,Proposal,1250.50,2026-12-31,,repa,No,');
      expect(text).not.toContain('Theirs');
      const filtered = await csvOf('/api/deals/export?stage=WON', admin);
      expect(lines(filtered.text)).toHaveLength(2);
      const list = await get('/api/deals?stage=WON', admin).expect(200);
      expect(lines(filtered.text)).toHaveLength(1 + list.body.meta.total);
    });

    it('tasks: view=overdue exports only overdue pending tasks; rep scope', async () => {
      const mk = (title: string, assigneeId: string, dueDate: Date, status: 'PENDING' | 'COMPLETED' = 'PENDING') =>
        prisma.task.create({ data: { title, assigneeId, dueDate, status, leadId: leadA.id } });
      await mk('Overdue mine', repA.id, daysAgo(2));
      await mk('Upcoming mine', repA.id, daysFromNow(2));
      await mk('Done old mine', repA.id, daysAgo(3), 'COMPLETED');
      await mk('Overdue theirs', repB.id, daysAgo(2));
      const adminOverdue = (await csvOf('/api/tasks/export?view=overdue', admin)).text;
      expect(adminOverdue).toContain('Overdue mine');
      expect(adminOverdue).toContain('Overdue theirs');
      expect(adminOverdue).not.toContain('Upcoming mine');
      expect(adminOverdue).not.toContain('Done old mine');
      const repOverdue = await csvOf('/api/tasks/export?view=overdue', repA);
      expect(lines(repOverdue.text)).toHaveLength(2);
      expect(repOverdue.text).toContain('Overdue mine,,Pending,');
      expect(repOverdue.text).toContain(',Yes,repa,Lead A,');
      expect(lines(repOverdue.text)[0]).toBe('Title,Description,Status,Due date,Overdue,Assignee,Lead,Deal,Contact,Completed,Created');
      const all = await csvOf('/api/tasks/export', repA);
      expect(lines(all.text)).toHaveLength(4);
    });

    it('contacts and companies: shared directory, search and filename', async () => {
      const company = await prisma.company.create({ data: { name: 'Acme, Inc.', createdById: admin.id, industry: 'Tech' } });
      await prisma.company.create({ data: { name: 'Other Co', createdById: admin.id } });
      await prisma.contact.create({ data: { firstName: 'Ann', lastName: 'Lee', email: 'ann@acme.com', companyId: company.id, createdById: repB.id } });
      await prisma.contact.create({ data: { firstName: 'Bob', lastName: 'Ray', createdById: repB.id } });
      const contacts = await csvOf('/api/contacts/export?search=ann', repA);
      expect(contacts.res.headers['content-disposition']).toContain('revcrm-contacts-');
      expect(lines(contacts.text)).toEqual([
        'First name,Last name,Email,Phone,Job title,Company,Archived,Created',
        expect.stringMatching(/^Ann,Lee,ann@acme\.com,,,"Acme, Inc\.",No,\d{4}-\d{2}-\d{2}$/),
      ]);
      const companies = await csvOf('/api/companies/export', repA);
      expect(companies.res.headers['content-disposition']).toContain('revcrm-companies-');
      expect(lines(companies.text)[0]).toBe('Name,Website,Industry,Contacts,Archived,Created');
      expect(lines(companies.text)).toHaveLength(3);
      expect(companies.text).toMatch(/"Acme, Inc\.",,Tech,1,No,/);
    });
  });
});
