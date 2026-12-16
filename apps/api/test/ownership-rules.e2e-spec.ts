import { Role } from '@prisma/client';
import { E2e, inDays, Who } from './e2e-helpers';

/** Who owns what: lead reassignment moves open work, inactive users get no new work, linked records agree. */
describe('Ownership rules (e2e)', () => {
  const t = new E2e();
  let admin: Who;
  let repA: Who;
  let repB: Who;

  beforeAll(() => t.boot());
  afterAll(() => t.close());
  beforeEach(async () => {
    await t.wipe();
    admin = await t.makeUser('admin@test.local', Role.ADMIN);
    repA = await t.makeUser('repa@test.local');
    repB = await t.makeUser('repb@test.local');
  });

  const newLead = async (who: Who, body: object = {}) => (await t.post('/api/leads', who, { name: 'Jane Doe', ...body }).expect(201)).body;
  const newDeal = async (who: Who, leadId: string, body: object = {}) =>
    (await t.post('/api/deals', who, { title: 'Deal', value: 100, leadId, ...body }).expect(201)).body;

  describe('reassigning a lead moves its open deals', () => {
    it('moves open deals and their automatic tasks, leaves Won, Lost, archived and manual work alone', async () => {
      const lead = await newLead(admin, { ownerId: repA.id });
      const open1 = await newDeal(admin, lead.id, { title: 'Open 1' });
      const open2 = await newDeal(admin, lead.id, { title: 'Open 2', stage: 'PROPOSAL' }); // creates a follow-up task
      const won = await newDeal(admin, lead.id, { title: 'Won', stage: 'WON' });
      const lost = await newDeal(admin, lead.id, { title: 'Lost', stage: 'LOST' });
      const archived = await newDeal(admin, lead.id, { title: 'Archived' });
      await t.post(`/api/deals/${archived.id}/archive`, admin).expect(200);
      const manual = (await t.post('/api/tasks', admin, { title: 'Manual', dueDate: inDays(3), leadId: lead.id, assigneeId: repA.id }).expect(201)).body;
      expect([open1, open2, won, lost, archived].every((d) => d.ownerId === repA.id)).toBe(true);

      await t.patch(`/api/leads/${lead.id}`, admin, { ownerId: repB.id }).expect(200);

      const owners = Object.fromEntries((await t.prisma.deal.findMany({ where: { leadId: lead.id } })).map((d) => [d.title, d.ownerId]));
      expect(owners).toEqual({
        'Open 1': repB.id, 'Open 2': repB.id, // moved
        Won: repA.id, Lost: repA.id, Archived: repA.id, // history stays
      });
      const tasks = await t.prisma.task.findMany({ where: { OR: [{ leadId: lead.id }, { dealId: { in: [open1.id, open2.id, won.id] } }] } });
      const byTitle = Object.fromEntries(tasks.map((x) => [x.title.split(':')[0], x.assigneeId]));
      expect(byTitle['First contact']).toBe(repB.id); // lead task
      expect(byTitle['Follow up on proposal']).toBe(repB.id); // task of a moved deal
      expect(byTitle['Kick-off']).toBe(repA.id); // task of the Won deal stays with the deal
      expect(byTitle['Manual']).toBe(repA.id);
      expect(manual.id).toBeDefined();

      // access follows: the new owner opens and edits the deal, the old owner gets 404
      await t.get(`/api/deals/${open1.id}`, repB).expect(200);
      await t.patch(`/api/deals/${open1.id}`, repB, { title: 'Renamed' }).expect(200);
      await t.get(`/api/deals/${open1.id}`, repA).expect(404);
      await t.get(`/api/deals/${won.id}`, repA).expect(200);
    });

    it('the lead assigned notification counts the moved deals and tasks', async () => {
      const lead = await newLead(admin, { ownerId: repA.id }); // First contact task
      await newDeal(admin, lead.id);
      await newDeal(admin, lead.id, { title: 'Second' });
      await t.patch(`/api/leads/${lead.id}`, admin, { ownerId: repB.id }).expect(200);
      const note = await t.prisma.notification.findFirstOrThrow({ where: { userId: repB.id, type: 'LEAD_ASSIGNED' } });
      expect(note.body).toBe('Includes 2 open deals and 1 open task.');
    });

    it('a lead with no deals keeps the old wording; unassigning moves nothing', async () => {
      const lead = await newLead(admin, { ownerId: repA.id });
      await t.patch(`/api/leads/${lead.id}`, admin, { ownerId: repB.id }).expect(200);
      expect((await t.prisma.notification.findFirstOrThrow({ where: { userId: repB.id, type: 'LEAD_ASSIGNED' } })).body).toBe('Includes 1 open task.');

      const other = await newLead(admin, { ownerId: repA.id, name: 'Other' });
      const deal = await newDeal(admin, other.id);
      await t.patch(`/api/leads/${other.id}`, admin, { ownerId: null }).expect(200);
      expect((await t.prisma.deal.findUniqueOrThrow({ where: { id: deal.id } })).ownerId).toBe(repA.id);
    });

    it('saving the lead without changing the owner moves nothing', async () => {
      const lead = await newLead(admin, { ownerId: repA.id });
      const deal = await newDeal(admin, lead.id, { ownerId: repB.id }); // deliberately split by an admin
      await t.patch(`/api/leads/${lead.id}`, admin, { notes: 'x', ownerId: repA.id }).expect(200);
      expect((await t.prisma.deal.findUniqueOrThrow({ where: { id: deal.id } })).ownerId).toBe(repB.id);
    });
  });

  describe('lead detail only offers what the viewer can open or change', () => {
    it('marks deals the rep cannot open and tasks the rep cannot update', async () => {
      const lead = await newLead(admin, { ownerId: repA.id });
      const mine = await newDeal(repA, lead.id, { title: 'Mine' });
      const theirs = await newDeal(admin, lead.id, { title: 'Theirs', ownerId: repB.id });
      const adminTask = (await t.post('/api/tasks', admin, { title: 'Admin task', dueDate: inDays(1), leadId: lead.id }).expect(201)).body;

      const asRep = (await t.get(`/api/leads/${lead.id}`, repA).expect(200)).body;
      const deals = Object.fromEntries(asRep.deals.map((d: any) => [d.title, d]));
      expect(deals.Mine).toMatchObject({ id: mine.id, canOpen: true });
      expect(deals.Theirs).toMatchObject({ id: theirs.id, canOpen: false, owner: { id: repB.id, name: 'repb' } });
      const tasks = Object.fromEntries(asRep.tasks.map((x: any) => [x.title, x]));
      expect(tasks['Admin task']).toMatchObject({ id: adminTask.id, canUpdate: false, assignee: { name: 'admin' } });
      expect(tasks['First contact: Jane Doe']).toMatchObject({ canUpdate: true });
      // and the API agrees with the flags
      await t.get(`/api/deals/${theirs.id}`, repA).expect(404);
      await t.patch(`/api/tasks/${adminTask.id}`, repA, { status: 'COMPLETED' }).expect(404);

      const asAdmin = (await t.get(`/api/leads/${lead.id}`, admin).expect(200)).body;
      expect(asAdmin.deals.every((d: any) => d.canOpen)).toBe(true);
      expect(asAdmin.tasks.every((x: any) => x.canUpdate)).toBe(true);
    });

    it('deal detail: the lead link is only offered when the viewer can open the lead; tasks carry canUpdate', async () => {
      const lead = await newLead(admin, { ownerId: repA.id });
      const deal = await newDeal(admin, lead.id, { ownerId: repB.id });
      await t.post('/api/tasks', admin, { title: 'For admin', dueDate: inDays(1), dealId: deal.id }).expect(201);

      const asB = (await t.get(`/api/deals/${deal.id}`, repB).expect(200)).body;
      expect(asB.lead).toMatchObject({ id: lead.id, name: 'Jane Doe', canOpen: false });
      expect(asB.lead.ownerId).toBeUndefined();
      expect(asB.tasks[0].canUpdate).toBe(false);
      await t.get(`/api/leads/${lead.id}`, repB).expect(404);

      const asAdmin = (await t.get(`/api/deals/${deal.id}`, admin).expect(200)).body;
      expect(asAdmin.lead.canOpen).toBe(true);
      expect(asAdmin.tasks[0].canUpdate).toBe(true);
    });
  });
  describe('inactive users get no new work, and existing work can still be saved', () => {
    let gone: Who;
    beforeEach(async () => {
      gone = await t.makeUser('gone@test.local', Role.SALES_REP);
    });
    const deactivate = () => t.prisma.user.update({ where: { id: gone.id }, data: { isActive: false } });

    it('a qualified lead owned by an inactive user gets its follow-up task assigned to the admin', async () => {
      const lead = await newLead(admin, { ownerId: gone.id });
      await deactivate();
      await t.prisma.task.deleteMany({ where: { leadId: lead.id } });
      await t.patch(`/api/leads/${lead.id}`, admin, { status: 'QUALIFIED' }).expect(200);
      const task = await t.prisma.task.findFirstOrThrow({ where: { leadId: lead.id } });
      expect(task).toMatchObject({ title: 'Follow up with qualified lead: Jane Doe', assigneeId: admin.id });
    });

    it('a new deal on a lead owned by an inactive user is owned by the admin, an explicit inactive owner is a 400', async () => {
      const lead = await newLead(admin, { ownerId: gone.id });
      await deactivate();
      expect((await newDeal(admin, lead.id)).ownerId).toBe(admin.id);
      await t.post('/api/deals', admin, { title: 'D', value: 1, leadId: lead.id, ownerId: gone.id }).expect(400);
      // and an active owner is still the default
      const other = await newLead(admin, { ownerId: repA.id, name: 'Other' });
      expect((await newDeal(admin, other.id)).ownerId).toBe(repA.id);
    });

    it('the Proposal and Won tasks of a deal with an inactive owner go to whoever moved the deal', async () => {
      const lead = await newLead(admin, { ownerId: gone.id });
      const deal = await newDeal(admin, lead.id, { ownerId: gone.id });
      await deactivate();
      await t.patch(`/api/deals/${deal.id}/stage`, admin, { stage: 'PROPOSAL' }).expect(200);
      const task = await t.prisma.task.findFirstOrThrow({ where: { dealId: deal.id } });
      expect(task.assigneeId).toBe(admin.id);
    });

    it('re-saving a lead, deal or task with its inactive owner or assignee works; a change to an inactive user still fails', async () => {
      const lead = await newLead(admin, { ownerId: gone.id });
      const deal = await newDeal(admin, lead.id, { ownerId: gone.id });
      const task = (await t.post('/api/tasks', admin, { title: 'T', dueDate: inDays(2), leadId: lead.id, assigneeId: gone.id }).expect(201)).body;
      await deactivate();

      await t.patch(`/api/leads/${lead.id}`, admin, { ownerId: gone.id, notes: 'saved' }).expect(200);
      await t.patch(`/api/deals/${deal.id}`, admin, { ownerId: gone.id, title: 'Saved' }).expect(200);
      await t.patch(`/api/tasks/${task.id}`, admin, { assigneeId: gone.id, title: 'Saved' }).expect(200);

      // moving work TO the inactive user is refused
      const fresh = await newLead(admin, { ownerId: repA.id, name: 'Fresh' });
      await t.patch(`/api/leads/${fresh.id}`, admin, { ownerId: gone.id }).expect(400);
      await t.post('/api/tasks', admin, { title: 'T2', dueDate: inDays(2), leadId: fresh.id, assigneeId: gone.id }).expect(400);
    });
  });
  describe('linked records must agree', () => {
    const MISMATCH = 'The contact does not work at that company.';
    let acme: { id: string };
    let globex: { id: string };
    let acmeContact: { id: string };
    let freeContact: { id: string };

    beforeEach(async () => {
      acme = await t.prisma.company.create({ data: { name: 'Acme', createdById: admin.id } });
      globex = await t.prisma.company.create({ data: { name: 'Globex', createdById: admin.id } });
      acmeContact = await t.prisma.contact.create({ data: { firstName: 'Al', lastName: 'Acme', companyId: acme.id, createdById: admin.id } });
      freeContact = await t.prisma.contact.create({ data: { firstName: 'Fay', lastName: 'Free', createdById: admin.id } });
    });

    it('lead: a contact from another company is a 400; the same company, no company or no contact are fine', async () => {
      const res = await t.post('/api/leads', repA, { name: 'X', companyId: globex.id, contactId: acmeContact.id });
      expect([res.status, res.body.message]).toEqual([400, MISMATCH]);
      await t.post('/api/leads', repA, { name: 'X', companyId: acme.id, contactId: acmeContact.id }).expect(201);
      await t.post('/api/leads', repA, { name: 'X', companyId: globex.id, contactId: freeContact.id }).expect(201); // contact has no company
      await t.post('/api/leads', repA, { name: 'X', contactId: acmeContact.id }).expect(201);
      await t.post('/api/leads', repA, { name: 'X', companyId: globex.id }).expect(201);
    });

    it('lead update: the check uses the values already on the lead too', async () => {
      const lead = await newLead(repA, { companyId: acme.id, contactId: acmeContact.id });
      // only the company changes: the contact the lead already has no longer fits
      expect((await t.patch(`/api/leads/${lead.id}`, repA, { companyId: globex.id })).body.message).toBe(MISMATCH);
      // only the contact changes
      const other = await newLead(repA, { companyId: globex.id, name: 'Other' });
      expect((await t.patch(`/api/leads/${other.id}`, repA, { contactId: acmeContact.id })).body.message).toBe(MISMATCH);
      // changing both to a fitting pair works; so does clearing the contact first
      await t.patch(`/api/leads/${lead.id}`, repA, { companyId: globex.id, contactId: null }).expect(200);
      // saving other fields never trips the check
      await t.patch(`/api/leads/${lead.id}`, repA, { notes: 'fine' }).expect(200);
    });

    it('deal: create and update reject a contact from another company', async () => {
      const lead = await newLead(repA);
      const bad = await t.post('/api/deals', repA, { title: 'D', value: 1, leadId: lead.id, companyId: globex.id, contactId: acmeContact.id });
      expect([bad.status, bad.body.message]).toEqual([400, MISMATCH]);
      const deal = await newDeal(repA, lead.id, { companyId: acme.id, contactId: acmeContact.id });
      expect((await t.patch(`/api/deals/${deal.id}`, repA, { companyId: globex.id })).body.message).toBe(MISMATCH);
      await t.patch(`/api/deals/${deal.id}`, repA, { companyId: globex.id, contactId: null }).expect(200);
      await t.patch(`/api/deals/${deal.id}`, repA, { title: 'Renamed' }).expect(200);
    });

    it('deal: a company or contact taken from the lead is merged in before the check', async () => {
      const lead = await newLead(repA, { companyId: acme.id });
      expect((await t.post('/api/deals', repA, { title: 'D', value: 1, leadId: lead.id, contactId: (await t.prisma.contact.create({ data: { firstName: 'G', lastName: 'G', companyId: globex.id, createdById: admin.id } })).id })).body.message).toBe(MISMATCH);
      const fine = await newDeal(repA, lead.id, { contactId: acmeContact.id });
      expect(fine.companyId).toBe(acme.id);
    });

    it('task: a deal that belongs to another lead is a 400', async () => {
      const leadOne = await newLead(repA, { name: 'One' });
      const leadTwo = await newLead(repA, { name: 'Two' });
      const dealOfTwo = await newDeal(repA, leadTwo.id);
      const res = await t.post('/api/tasks', repA, { title: 'T', dueDate: inDays(2), leadId: leadOne.id, dealId: dealOfTwo.id });
      expect([res.status, res.body.message]).toEqual([400, 'The deal does not belong to that lead.']);
      expect(await t.prisma.task.count({ where: { title: 'T' } })).toBe(0);
      await t.post('/api/tasks', repA, { title: 'T', dueDate: inDays(2), leadId: leadTwo.id, dealId: dealOfTwo.id }).expect(201);
      await t.post('/api/tasks', repA, { title: 'T', dueDate: inDays(2), dealId: dealOfTwo.id }).expect(201);
    });
  });
});
