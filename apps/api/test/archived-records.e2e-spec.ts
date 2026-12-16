import { Role } from '@prisma/client';
import { E2e, inDays, Who } from './e2e-helpers';

const DAY_MS = 86_400_000;
const ARCHIVED = (what: string) => `This ${what} is archived. Restore it first.`;

/** Archived records are read-only. Archive and restore themselves still work. */
describe('Archived records are read-only (e2e)', () => {
  const t = new E2e();
  let admin: Who;
  let rep: Who;
  let lead: any;
  let deal: any;
  let company: any;
  let contact: any;

  beforeAll(() => t.boot());
  afterAll(() => t.close());
  beforeEach(async () => {
    await t.wipe();
    admin = await t.makeUser('admin@test.local', Role.ADMIN);
    rep = await t.makeUser('rep@test.local');
    company = await t.prisma.company.create({ data: { name: 'Acme', createdById: admin.id } });
    contact = await t.prisma.contact.create({ data: { firstName: 'Jo', lastName: 'Li', createdById: admin.id } });
    lead = (await t.post('/api/leads', rep, { name: 'Lead' }).expect(201)).body;
    deal = (await t.post('/api/deals', rep, { title: 'Deal', value: 5, leadId: lead.id }).expect(201)).body;
  });

  const task = (extra: object) => ({ title: 'T', dueDate: inDays(2), ...extra });

  describe('leads', () => {
    beforeEach(async () => {
      // a lead with no open deals, so archiving it touches nothing else
      lead = (await t.post('/api/leads', rep, { name: 'Solo' }).expect(201)).body;
      await t.post(`/api/leads/${lead.id}/archive`, rep).expect(200);
    });

    it('update -> 400, the lead is unchanged', async () => {
      const res = await t.patch(`/api/leads/${lead.id}`, rep, { status: 'QUALIFIED', name: 'Changed' });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe(ARCHIVED('lead'));
      expect(await t.prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).toMatchObject({ name: 'Solo', status: 'NEW' });
      await t.patch(`/api/leads/${lead.id}`, admin, { ownerId: admin.id }).expect(400); // admins too
    });

    it('a new task, note or deal on it -> 400', async () => {
      expect((await t.post('/api/tasks', rep, task({ leadId: lead.id }))).body.message).toBe(ARCHIVED('lead'));
      expect((await t.post('/api/activities', rep, { body: 'hi', leadId: lead.id })).body.message).toBe(ARCHIVED('lead'));
      expect((await t.post('/api/deals', rep, { title: 'D', value: 1, leadId: lead.id })).body.message).toBe(ARCHIVED('lead'));
    });

    it('it can still be read, and restored and edited again', async () => {
      await t.get(`/api/leads/${lead.id}`, rep).expect(200);
      await t.get(`/api/activities?leadId=${lead.id}`, rep).expect(200);
      await t.post(`/api/leads/${lead.id}/restore`, rep).expect(200);
      await t.patch(`/api/leads/${lead.id}`, rep, { name: 'Edited' }).expect(200);
      await t.post('/api/tasks', rep, task({ leadId: lead.id })).expect(201);
    });
  });

  describe('deals', () => {
    beforeEach(async () => {
      await t.post(`/api/deals/${deal.id}/archive`, rep).expect(200);
    });

    it('update and stage change -> 400, nothing is written', async () => {
      expect((await t.patch(`/api/deals/${deal.id}`, rep, { title: 'Changed' })).body.message).toBe(ARCHIVED('deal'));
      expect((await t.patch(`/api/deals/${deal.id}/stage`, rep, { stage: 'WON' })).body.message).toBe(ARCHIVED('deal'));
      expect(await t.prisma.deal.findUniqueOrThrow({ where: { id: deal.id } })).toMatchObject({ title: 'Deal', stage: 'NEW_OPPORTUNITY', closedAt: null });
      expect(await t.prisma.dealStageHistory.count({ where: { dealId: deal.id } })).toBe(1);
      expect(await t.prisma.task.count({ where: { dealId: deal.id } })).toBe(0); // no kick-off task
    });

    it('a new task or note on it -> 400', async () => {
      expect((await t.post('/api/tasks', rep, task({ dealId: deal.id }))).body.message).toBe(ARCHIVED('deal'));
      expect((await t.post('/api/activities', rep, { body: 'hi', dealId: deal.id })).body.message).toBe(ARCHIVED('deal'));
    });

    it('restore makes it editable again', async () => {
      await t.post(`/api/deals/${deal.id}/restore`, rep).expect(200);
      await t.patch(`/api/deals/${deal.id}`, rep, { title: 'Changed' }).expect(200);
      await t.patch(`/api/deals/${deal.id}/stage`, rep, { stage: 'WON' }).expect(200);
    });
  });

  describe('contacts and linked records', () => {
    it('a task on an archived contact -> 400', async () => {
      await t.post(`/api/contacts/${contact.id}/archive`, admin).expect(200);
      const res = await t.post('/api/tasks', admin, task({ contactId: contact.id }));
      expect(res.status).toBe(400);
      expect(res.body.message).toBe(ARCHIVED('contact'));
    });

    it('an archived company or contact cannot be linked to a lead, deal or contact', async () => {
      await t.post(`/api/companies/${company.id}/archive`, admin).expect(200);
      await t.post(`/api/contacts/${contact.id}/archive`, admin).expect(200);
      const company400 = ARCHIVED('company');
      const contact400 = ARCHIVED('contact');

      expect((await t.post('/api/leads', rep, { name: 'X', companyId: company.id })).body.message).toBe(company400);
      expect((await t.post('/api/leads', rep, { name: 'X', contactId: contact.id })).body.message).toBe(contact400);
      expect((await t.patch(`/api/leads/${lead.id}`, rep, { companyId: company.id })).body.message).toBe(company400);
      expect((await t.patch(`/api/leads/${lead.id}`, rep, { contactId: contact.id })).body.message).toBe(contact400);
      expect((await t.post('/api/deals', rep, { title: 'D', value: 1, leadId: lead.id, companyId: company.id })).body.message).toBe(company400);
      expect((await t.post('/api/deals', rep, { title: 'D', value: 1, leadId: lead.id, contactId: contact.id })).body.message).toBe(contact400);
      expect((await t.patch(`/api/deals/${deal.id}`, rep, { companyId: company.id })).body.message).toBe(company400);
      expect((await t.patch(`/api/deals/${deal.id}`, rep, { contactId: contact.id })).body.message).toBe(contact400);
      expect((await t.post('/api/contacts', admin, { firstName: 'A', lastName: 'B', companyId: company.id })).body.message).toBe(company400);
      const other = (await t.post('/api/contacts', admin, { firstName: 'A', lastName: 'B' }).expect(201)).body;
      expect((await t.patch(`/api/contacts/${other.id}`, admin, { companyId: company.id })).body.message).toBe(company400);
    });

    it('re-sending a link that was already there still works after the company is archived', async () => {
      await t.patch(`/api/leads/${lead.id}`, rep, { companyId: company.id }).expect(200);
      await t.post(`/api/companies/${company.id}/archive`, admin).expect(200);
      await t.patch(`/api/leads/${lead.id}`, rep, { companyId: company.id, notes: 'still fine' }).expect(200);
      // a deal created on that lead inherits the archived company without being blocked
      await t.post('/api/deals', rep, { title: 'D2', value: 1, leadId: lead.id }).expect(201);
    });

    it('archived companies and contacts can still be edited and restored', async () => {
      await t.post(`/api/companies/${company.id}/archive`, admin).expect(200);
      await t.patch(`/api/companies/${company.id}`, admin, { industry: 'Tech' }).expect(200);
      await t.post(`/api/companies/${company.id}/restore`, admin).expect(200);
      await t.patch(`/api/leads/${lead.id}`, rep, { companyId: company.id }).expect(200);
    });
  });
});

/** Archiving a lead archives its open deals; restoring brings back exactly those. */
describe('Archiving a lead archives its open deals (e2e)', () => {
  const t = new E2e();
  let admin: Who;
  let rep: Who;
  let lead: any;

  beforeAll(() => t.boot());
  afterAll(() => t.close());
  beforeEach(async () => {
    await t.wipe();
    admin = await t.makeUser('admin@test.local', Role.ADMIN);
    rep = await t.makeUser('rep@test.local');
    lead = (await t.post('/api/leads', rep, { name: 'Lead' }).expect(201)).body;
  });

  const deal = async (title: string, extra: object = {}) =>
    (await t.post('/api/deals', rep, { title, value: 1000, leadId: lead.id, ...extra }).expect(201)).body;
  const dealRow = (id: string) => t.prisma.deal.findUniqueOrThrow({ where: { id } });

  it('archives open deals with the same timestamp and leaves Won and Lost alone', async () => {
    const open = await deal('Open');
    const proposal = await deal('Proposal', { stage: 'PROPOSAL' });
    const won = await deal('Won', { stage: 'WON' });
    const lost = await deal('Lost', { stage: 'LOST' });

    const res = await t.post(`/api/leads/${lead.id}/archive`, rep).expect(200);
    const archivedAt = new Date(res.body.archivedAt);
    expect((await dealRow(open.id)).archivedAt).toEqual(archivedAt);
    expect((await dealRow(proposal.id)).archivedAt).toEqual(archivedAt);
    expect((await dealRow(won.id)).archivedAt).toBeNull();
    expect((await dealRow(lost.id)).archivedAt).toBeNull();

    // the open deals are gone from the list and the board, the Won one is not
    const titles = (await t.get('/api/deals', rep).expect(200)).body.data.map((d: any) => d.title).sort();
    expect(titles).toEqual(['Lost', 'Won']);
    const board = (await t.get('/api/deals/board', rep).expect(200)).body;
    expect(board.columns.flatMap((c: any) => c.deals).map((c: any) => c.title).sort()).toEqual(['Lost', 'Won']);
  });

  it('restore brings back exactly the deals archived with the lead', async () => {
    const withLead = await deal('With lead');
    const earlier = await deal('Archived earlier');
    await t.post(`/api/deals/${earlier.id}/archive`, rep).expect(200);
    const earlierAt = (await dealRow(earlier.id)).archivedAt;

    await t.post(`/api/leads/${lead.id}/archive`, rep).expect(200);
    expect((await dealRow(earlier.id)).archivedAt).toEqual(earlierAt); // not re-stamped
    await t.post(`/api/leads/${lead.id}/restore`, rep).expect(200);

    expect((await dealRow(withLead.id)).archivedAt).toBeNull();
    expect((await dealRow(earlier.id)).archivedAt).toEqual(earlierAt); // stays archived
    expect((await t.get('/api/deals', rep).expect(200)).body.data.map((d: any) => d.title)).toEqual(['With lead']);
  });

  it('archiving or restoring twice changes nothing', async () => {
    const d = await deal('Open');
    const first = (await t.post(`/api/leads/${lead.id}/archive`, rep).expect(200)).body.archivedAt;
    const second = (await t.post(`/api/leads/${lead.id}/archive`, rep).expect(200)).body.archivedAt;
    expect(second).toBe(first);
    expect((await dealRow(d.id)).archivedAt!.toISOString()).toBe(first);
    await t.post(`/api/leads/${lead.id}/restore`, rep).expect(200);
    await t.post(`/api/leads/${lead.id}/restore`, rep).expect(200);
    expect((await dealRow(d.id)).archivedAt).toBeNull();
  });

  it('an archived deal cannot be restored while its lead is archived', async () => {
    const d = await deal('Open');
    await t.post(`/api/leads/${lead.id}/archive`, rep).expect(200);
    const res = await t.post(`/api/deals/${d.id}/restore`, rep);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe(ARCHIVED('lead'));
    await t.post(`/api/deals/${d.id}/archive`, rep).expect(200); // archiving again keeps the timestamp
    await t.post(`/api/leads/${lead.id}/restore`, rep).expect(200);
    expect((await dealRow(d.id)).archivedAt).toBeNull();
  });

  describe('tasks on archived records leave the open views and the dashboard', () => {
    const summary = async () => (await t.get('/api/dashboard/summary', admin).expect(200)).body;
    const view = async (v: string) => (await t.get(`/api/tasks?view=${v}&pageSize=100`, admin).expect(200)).body;
    const titles = (body: any) => body.data.map((x: any) => x.title).sort();

    it('upcoming, overdue, open, dashboard numbers and the CSV export follow', async () => {
      const otherLead = (await t.post('/api/leads', rep, { name: 'Other' }).expect(201)).body;
      await t.prisma.task.deleteMany(); // drop the First contact tasks, set up exactly what the test counts
      const mk = (title: string, leadId: string | null, dueDate: Date, dealId?: string) =>
        t.prisma.task.create({ data: { title, dueDate, assigneeId: rep.id, leadId, dealId, createdById: admin.id } });
      const d = await deal('Open');
      await mk('Lead overdue', lead.id, new Date(Date.now() - 2 * DAY_MS));
      await mk('Lead upcoming', lead.id, new Date(Date.now() + 2 * DAY_MS));
      await mk('Deal overdue', null, new Date(Date.now() - 3 * DAY_MS), d.id);
      await mk('Other overdue', otherLead.id, new Date(Date.now() - 1 * DAY_MS));
      await mk('Other upcoming', otherLead.id, new Date(Date.now() + 1 * DAY_MS));

      expect(await summary()).toMatchObject({ tasks: { pending: 5, overdue: 3 } });
      expect(titles(await view('open'))).toHaveLength(5);

      await t.post(`/api/leads/${lead.id}/archive`, rep).expect(200); // also archives the open deal

      expect(await summary()).toMatchObject({ tasks: { pending: 2, overdue: 1 } });
      expect(titles(await view('upcoming'))).toEqual(['Other upcoming']);
      expect(titles(await view('overdue'))).toEqual(['Other overdue']);
      expect(titles(await view('open'))).toEqual(['Other overdue', 'Other upcoming']);
      expect(titles(await view('all'))).toHaveLength(5); // All still lists them
      const reps = (await summary()).reps.find((r: any) => r.userId === rep.id);
      expect(reps).toMatchObject({ pendingTasks: 2, overdueTasks: 1 });

      // the CSV export follows the list it is exported from
      const csv = (await t.get('/api/tasks/export?view=overdue', admin).expect(200)).text;
      expect(csv).toContain('Other overdue');
      expect(csv).not.toContain('Lead overdue');
      expect(csv).not.toContain('Deal overdue');

      await t.post(`/api/leads/${lead.id}/restore`, rep).expect(200);
      expect(await summary()).toMatchObject({ tasks: { pending: 5, overdue: 3 } });
    });

    it('won revenue and Won deals of an archived lead stay in the numbers', async () => {
      await deal('Won deal', { stage: 'WON', value: 700 });
      await t.post(`/api/leads/${lead.id}/archive`, rep).expect(200);
      expect((await summary()).deals).toMatchObject({ wonCount: 1, wonValue: 700 });
    });
  });
});
