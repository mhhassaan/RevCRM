import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { configureApp } from '../src/setup';

const PASSWORD = 'Password123!';
type Who = { id: string; email: string; cookie: string };

describe('CSV import (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  let admin: Who;
  let repA: Who;
  let repB: Who;

  async function makeUser(email: string, role: Role = Role.SALES_REP, name?: string): Promise<Who> {
    const u = await prisma.user.create({
      data: { email, name: name ?? email.split('@')[0], role, passwordHash: bcrypt.hashSync(PASSWORD, 4) },
    });
    const res = await http().post('/api/auth/login').send({ email, password: PASSWORD });
    return { id: u.id, email, cookie: (res.headers['set-cookie'] as unknown as string[])[0].split(';')[0] };
  }

  async function wipe() {
    await prisma.activity.deleteMany();
    await prisma.task.deleteMany();
    await prisma.automationRun.deleteMany();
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
    admin = await makeUser('admin@test.local', Role.ADMIN, 'Ada Admin');
    repA = await makeUser('repa@test.local', Role.SALES_REP, 'Rita Rep');
    repB = await makeUser('repb@test.local');
  });

  const post = (entity: string, who: Who | undefined, csv: string, dryRun: boolean) => {
    const r = http().post(`/api/${entity}/import`);
    return (who ? r.set('Cookie', who.cookie) : r).send({ csv, dryRun });
  };
  const exportCsv = (entity: string, who: Who) =>
    http().get(`/api/${entity}/export`).set('Cookie', who.cookie).buffer(true).then((r) => r.text as string);

  // ---------- auth + limits ----------

  it.each(['leads', 'contacts', 'companies'])('%s: 401 without a session', async (entity) => {
    await post(entity, undefined, 'Name\nx', true).expect(401);
  });

  it('validates the body', async () => {
    await http().post('/api/leads/import').set('Cookie', admin.cookie).send({ csv: 5, dryRun: 'x' }).expect(400);
    await http().post('/api/leads/import').set('Cookie', admin.cookie).send({ dryRun: true }).expect(400);
  });

  it('rejects more than 1,000 rows with a clear 400', async () => {
    const csv = 'Name\n' + Array.from({ length: 1001 }, (_, i) => `Lead ${i}`).join('\n');
    const res = await post('leads', admin, csv, true).expect(400);
    expect(res.body.message).toMatch(/1,001 rows.*limit is 1,000/);
  });

  it('accepts a body above the default 100 kb (up to 1 MB of text) and rejects text above 1 MB', async () => {
    const note = 'x'.repeat(900);
    const csv = 'Name,Notes\n' + Array.from({ length: 300 }, (_, i) => `Lead ${i},${note}`).join('\n'); // ~270 kb
    const ok = await post('leads', admin, csv, true).expect(200);
    expect(ok.body.total).toBe(300);
    const res = await post('leads', admin, 'Name\n' + 'x'.repeat(1_100_000), true).expect(400);
    expect(res.body.message).toMatch(/1 MB/);
    // other routes keep the small default limit
    await http().post('/api/leads').set('Cookie', admin.cookie).send({ name: 'x'.repeat(200_000) }).expect(413);
  });

  // ---------- leads ----------

  const LEADS_CSV = [
    'Name,Email,Phone,Company,Source,Status,Priority,Owner,Notes',
    'Jane Doe,Jane@Acme.com,"+1 555 0100",Acme,Social media,Qualified,High,,"Said ""hi"",\nthen left"',
    'Bob Roe,bob@x.com,,Unknown Inc,WEBSITE,new,low,,',
    'Cy Poe,,,,,,,,',
  ].join('\r\n');

  it('leads: dry run reports counts, warnings and a normalised preview, and writes nothing', async () => {
    await prisma.company.create({ data: { name: 'ACME', createdById: admin.id } });
    const res = await post('leads', repA, 'Name,Email,Favourite colour,Source,Status,Priority,Company\nJane,j@x.com,red,social_media,Qualified,high,acme\nBob,,blue,Website,,,Zed\n', true).expect(200);
    expect(res.body).toMatchObject({ total: 2, valid: 2, errors: [], imported: 0 });
    expect(res.body.warnings).toEqual([expect.objectContaining({ row: 1, column: 'Favourite colour' })]);
    expect(res.body.preview[0].values).toMatchObject({
      Name: 'Jane', Email: 'j@x.com', Source: 'Social media', Status: 'Qualified', Priority: 'High', Company: 'ACME', Owner: 'Rita Rep',
    });
    expect(res.body.preview[1].values).toMatchObject({ Company: 'Zed', Status: 'New', Priority: 'Medium' });
    expect(await prisma.lead.count()).toBe(0);
  });

  it('leads: row errors carry spreadsheet row numbers and columns', async () => {
    const csv = [
      'Name,Email,Source,Status',
      'Ok One,ok@x.com,Website,New',
      ',nobody@x.com,Website,New', // row 3: name missing
      'Bad Email,not-an-email,Website,New', // row 4
      'Bad Enum,e@x.com,Telepathy,Hot', // row 5: two errors
      'Dup,ok@x.com,Website,New', // row 6: duplicate of row 2
      'Short,s@x.com', // row 7: wrong column count
    ].join('\n');
    const res = await post('leads', admin, csv, true).expect(200);
    expect(res.body.total).toBe(6);
    expect(res.body.valid).toBe(1);
    const at = (row: number) => res.body.errors.filter((e: any) => e.row === row);
    expect(at(3)).toEqual([expect.objectContaining({ column: 'Name' })]);
    expect(at(4)).toEqual([expect.objectContaining({ column: 'Email', message: 'Email must be an email' })]);
    expect(at(5).map((e: any) => e.column).sort()).toEqual(['Source', 'Status']);
    expect(at(5)[0].message).toMatch(/Use one of/);
    expect(at(6)[0]).toMatchObject({ column: 'Email', message: expect.stringContaining('row 2') });
    expect(at(7)[0].message).toMatch(/2 values but the header has 4/);
    const rows = res.body.errors.map((e: any) => e.row);
    expect([...rows].sort((a, b) => a - b)).toEqual(rows);
  });

  it('leads: missing required column is one file-level error', async () => {
    const res = await post('leads', admin, 'Email\nx@x.com\ny@x.com', true).expect(200);
    expect(res.body.errors).toHaveLength(1);
    expect(res.body.errors[0]).toMatchObject({ row: 1, column: 'Name' });
    expect(res.body.valid).toBe(0);
  });

  it('leads: unterminated quote is reported, not a 500', async () => {
    const res = await post('leads', admin, 'Name\n"oops\nx', true).expect(200);
    expect(res.body.errors[0].message).toMatch(/not valid CSV/);
  });

  it('leads: commit writes every row (company linked or free text), automation tasks exactly once', async () => {
    const acme = await prisma.company.create({ data: { name: 'Acme', createdById: admin.id } });
    const res = await post('leads', repA, LEADS_CSV, false).expect(200);
    expect(res.body).toMatchObject({ total: 3, valid: 3, imported: 3 });
    const leads = await prisma.lead.findMany({ orderBy: { name: 'asc' } });
    expect(leads.map((l) => l.name)).toEqual(['Bob Roe', 'Cy Poe', 'Jane Doe']);
    expect(leads.every((l) => l.ownerId === repA.id)).toBe(true);
    const jane = leads.find((l) => l.name === 'Jane Doe')!;
    expect(jane).toMatchObject({ email: 'jane@acme.com', phone: '+1 555 0100', companyId: acme.id, source: 'SOCIAL_MEDIA', status: 'QUALIFIED', priority: 'HIGH' });
    expect(jane.notes).toBe('Said "hi",\nthen left');
    expect(leads.find((l) => l.name === 'Bob Roe')).toMatchObject({ companyName: 'Unknown Inc', companyId: null, status: 'NEW', priority: 'LOW', source: 'WEBSITE' });
    expect(leads.find((l) => l.name === 'Cy Poe')).toMatchObject({ source: 'OTHER', status: 'NEW', priority: 'MEDIUM' });
    // automation: every imported lead gets one First contact task, and only the Qualified lead a follow-up; all for the owner
    const tasks = await prisma.task.findMany({ orderBy: { title: 'asc' } });
    expect(tasks.map((t) => t.title)).toEqual([
      'First contact: Bob Roe', 'First contact: Cy Poe', 'First contact: Jane Doe', 'Follow up with qualified lead: Jane Doe',
    ]);
    expect(tasks.every((t) => t.assigneeId === repA.id && t.source === 'AUTOMATION')).toBe(true);
    expect(await prisma.automationRun.count({ where: { rule: 'LEAD_QUALIFIED_FOLLOW_UP' } })).toBe(1);
    expect(await prisma.automationRun.count({ where: { rule: 'LEAD_CREATED_FIRST_CONTACT' } })).toBe(3);
  });

  it('leads: commit with any error writes nothing and returns the report in a 400', async () => {
    const csv = 'Name,Email\nGood,g@x.com\nBad,not-an-email\nAlso Good,a@x.com\n';
    const res = await post('leads', admin, csv, false).expect(400);
    expect(res.body.message).toMatch(/Nothing was imported: 1 row has problems/);
    expect(res.body.report).toMatchObject({ total: 3, valid: 2, errors: [expect.objectContaining({ row: 3, column: 'Email' })] });
    expect(await prisma.lead.count()).toBe(0);
    expect(await prisma.task.count()).toBe(0);
  });

  it('leads: owner rules', async () => {
    // rep: own email / own name ok, someone else not, unknown not
    let res = await post('leads', repA, 'Name,Owner\nA,repa@test.local\nB,Rita Rep\nC,repb@test.local\nD,nobody@x.com\nE,Unassigned\n', true).expect(200);
    expect(res.body.errors.map((e: any) => e.row)).toEqual([4, 5, 6]);
    expect(res.body.errors[0].message).toMatch(/Only an admin/);
    expect(res.body.errors[1].message).toMatch(/does not match any user/);
    // admin: email or name, unassigned, default = self
    res = await post('leads', admin, 'Name,Owner\nA,repb@test.local\nB,Rita Rep\nC,Unassigned\nD,\n', false).expect(200);
    const byName = Object.fromEntries((await prisma.lead.findMany()).map((l) => [l.name, l.ownerId]));
    expect(byName).toEqual({ A: repB.id, B: repA.id, C: null, D: admin.id });
    // inactive owner
    await prisma.user.update({ where: { id: repB.id }, data: { isActive: false } });
    res = await post('leads', admin, 'Name,Owner\nX,repb@test.local', true).expect(200);
    expect(res.body.errors[0].message).toMatch(/inactive/);
  });

  it('leads: round trip export -> import (admin), then the same file as a rep owner is rejected', async () => {
    await prisma.lead.create({ data: { name: '=cmd|x', email: 'a@x.com', phone: '+15550100', ownerId: repA.id, status: 'QUALIFIED', source: 'REFERRAL', priority: 'HIGH', notes: 'a, "b"\nc', companyName: 'Free Text' } });
    await prisma.lead.create({ data: { name: 'Plain', ownerId: null } });
    const csv = await exportCsv('leads', admin);
    await prisma.leadStatusHistory.deleteMany();
    await prisma.lead.deleteMany();
    const dry = await post('leads', admin, csv, true).expect(200);
    expect(dry.body).toMatchObject({ total: 2, valid: 2, errors: [], warnings: [] });
    await post('leads', admin, csv, false).expect(200);
    const back = await prisma.lead.findMany({ orderBy: { name: 'asc' } });
    expect(back.map((l) => l.name)).toEqual(['=cmd|x', 'Plain']);
    expect(back[0]).toMatchObject({ phone: '+15550100', ownerId: repA.id, status: 'QUALIFIED', source: 'REFERRAL', priority: 'HIGH', notes: 'a, "b"\nc', companyName: 'Free Text' });
    expect(back[1].ownerId).toBeNull();
    const asRep = await post('leads', repB, csv, true).expect(200);
    expect(asRep.body.errors.length).toBeGreaterThan(0);
  });

  // ---------- contacts ----------

  it('contacts: dry run, row errors (unknown company, duplicate email), commit and createdBy', async () => {
    await prisma.company.create({ data: { name: 'Acme', createdById: admin.id } });
    const csv = [
      'First name,Last name,Email,Phone,Job title,Company',
      'Jane,Doe,jane@x.com,,CTO,acme',
      'Bob,Roe,,,,Nowhere Ltd', // row 3
      'Ann,Poe,JANE@x.com,,,', // row 4 duplicate
      ',Lee,,,,', // row 5
    ].join('\n');
    const dry = await post('contacts', repA, csv, true).expect(200);
    expect(dry.body).toMatchObject({ total: 4, valid: 1 });
    expect(dry.body.errors.map((e: any) => [e.row, e.column])).toEqual([[3, 'Company'], [4, 'Email'], [5, 'First name']]);
    await post('contacts', repA, csv, false).expect(400);
    expect(await prisma.contact.count()).toBe(0);

    const good = 'first_name,LAST NAME,E-mail,Title,Company\nJane,Doe,jane@x.com,CTO,ACME\nBob,Roe,,,\n';
    const res = await post('contacts', repA, good, false).expect(200);
    expect(res.body.imported).toBe(2);
    const rows = await prisma.contact.findMany({ include: { company: true }, orderBy: { firstName: 'asc' } });
    expect(rows.map((c) => c.createdById)).toEqual([repA.id, repA.id]);
    expect(rows[1]).toMatchObject({ jobTitle: 'CTO', email: 'jane@x.com' });
    expect(rows[1].company?.name).toBe('Acme');
  });

  it('contacts: round trip', async () => {
    const c = await prisma.company.create({ data: { name: 'Acme, Inc.', createdById: admin.id } });
    await prisma.contact.create({ data: { firstName: 'Zoë', lastName: "O'Neil", email: 'z@x.com', phone: '+1', jobTitle: 'CTO', companyId: c.id, createdById: repA.id } });
    const csv = await exportCsv('contacts', repA);
    await prisma.contact.deleteMany();
    const res = await post('contacts', repA, csv, false).expect(200);
    expect(res.body.imported).toBe(1);
    expect(await prisma.contact.findFirst()).toMatchObject({ firstName: 'Zoë', lastName: "O'Neil", phone: '+1', companyId: c.id });
  });

  // ---------- companies ----------

  it('companies: duplicates in the file and against existing companies are row errors', async () => {
    await prisma.company.create({ data: { name: 'Existing', createdById: admin.id } });
    const csv = [
      'Name,Website,Industry',
      'Alpha,https://alpha.com,Software',
      'existing,,', // row 3
      'ALPHA,,', // row 4
      'Gamma,alpha.com,', // row 5 website without protocol
    ].join('\n');
    const res = await post('companies', repA, csv, true).expect(200);
    expect(res.body).toMatchObject({ total: 4, valid: 1 });
    expect(res.body.errors.map((e: any) => [e.row, e.column])).toEqual([[3, 'Name'], [4, 'Name'], [5, 'Website']]);
    expect(res.body.errors[0].message).toMatch(/already exists/);
    expect(res.body.errors[1].message).toMatch(/row 2/);
  });

  it('companies: commit writes all rows with createdBy = importer; round trip after deleting', async () => {
    const res = await post('companies', repA, 'Name,Website,Industry\nAlpha,https://alpha.com,Software\nBeta,,\n', false).expect(200);
    expect(res.body).toMatchObject({ imported: 2 });
    const rows = await prisma.company.findMany({ orderBy: { name: 'asc' } });
    expect(rows.map((c) => c.createdById)).toEqual([repA.id, repA.id]);
    const csv = await exportCsv('companies', repA);
    await post('companies', repA, csv, true).expect(200).then((r) => expect(r.body.errors).toHaveLength(2)); // same names exist
    await prisma.company.deleteMany();
    const again = await post('companies', repA, csv, false).expect(200);
    expect(again.body).toMatchObject({ total: 2, imported: 2, warnings: [] });
  });

  it('companies: nothing written when one row is bad', async () => {
    await post('companies', admin, 'Name\nOk\n\n', false).expect(200);
    await post('companies', admin, 'Name,Website\nFine,\nBad,notaurl\n', false).expect(400);
    expect(await prisma.company.count()).toBe(1);
  });
});
