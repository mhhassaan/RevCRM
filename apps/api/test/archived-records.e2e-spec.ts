import { Role } from '@prisma/client';
import { E2e, inDays, Who } from './e2e-helpers';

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
