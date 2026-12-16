import { Role } from '@prisma/client';
import { E2e, Who } from './e2e-helpers';

/** Deal stage changes lock the row: simultaneous moves run one after the other. */
describe('Deal stage change locking (e2e)', () => {
  const t = new E2e();
  let admin: Who;
  let rep: Who;
  let deal: { id: string };

  beforeAll(() => t.boot());
  afterAll(() => t.close());
  beforeEach(async () => {
    await t.wipe();
    admin = await t.makeUser('admin@test.local', Role.ADMIN);
    rep = await t.makeUser('rep@test.local');
    const lead = await t.prisma.lead.create({ data: { name: 'Lead', ownerId: rep.id } });
    deal = (await t.post('/api/deals', rep, { title: 'Deal', value: 100, leadId: lead.id }).expect(201)).body;
  });

  const historyOf = () => t.prisma.dealStageHistory.findMany({ where: { dealId: deal.id }, orderBy: { changedAt: 'asc' } });
  const stageNotes = () => t.prisma.notification.count({ where: { dealId: deal.id, type: 'DEAL_STAGE_CHANGED' } });

  it('5 identical concurrent moves write exactly one history row and one notification', async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, () => t.patch(`/api/deals/${deal.id}/stage`, admin, { stage: 'PROPOSAL' })),
    );
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    expect(results.every((r) => r.body.stage === 'PROPOSAL')).toBe(true);

    const history = await historyOf();
    expect(history.map((h) => [h.fromStage, h.toStage])).toEqual([[null, 'NEW_OPPORTUNITY'], ['NEW_OPPORTUNITY', 'PROPOSAL']]);
    expect(await stageNotes()).toBe(1); // sent to the rep, the admin is the actor
    expect(await t.prisma.task.count({ where: { dealId: deal.id } })).toBe(1); // the Proposal follow-up
  });

  it('concurrent moves to different stages keep the history chain unbroken', async () => {
    await Promise.all([
      t.patch(`/api/deals/${deal.id}/stage`, admin, { stage: 'PROPOSAL' }),
      t.patch(`/api/deals/${deal.id}/stage`, rep, { stage: 'NEGOTIATION' }),
      t.patch(`/api/deals/${deal.id}/stage`, admin, { stage: 'WON' }),
    ]);
    const history = (await historyOf()).filter((h) => h.fromStage !== null);
    expect(history).toHaveLength(3);
    // every row starts where the previous one ended
    for (let i = 1; i < history.length; i++) expect(history[i].fromStage).toBe(history[i - 1].toStage);
    const final = await t.prisma.deal.findUniqueOrThrow({ where: { id: deal.id } });
    expect(final.stage).toBe(history[history.length - 1].toStage);
    expect(final.closedAt !== null).toBe(final.stage === 'WON');
  });

  it('a same-stage move writes no history row and no notification, and keeps closedAt', async () => {
    const won = (await t.patch(`/api/deals/${deal.id}/stage`, admin, { stage: 'WON' }).expect(200)).body;
    const before = { history: (await historyOf()).length, notes: await stageNotes() };

    const same = await t.patch(`/api/deals/${deal.id}/stage`, admin, { stage: 'WON' }).expect(200);
    expect(same.body.closedAt).toBe(won.closedAt);
    expect({ history: (await historyOf()).length, notes: await stageNotes() }).toEqual(before);
  });

  it('a same-stage move with a note only saves the note', async () => {
    await t.patch(`/api/deals/${deal.id}/stage`, rep, { stage: 'NEW_OPPORTUNITY', note: 'Called them' }).expect(200);
    expect(await historyOf()).toHaveLength(1);
    const acts = await t.prisma.activity.findMany({ where: { dealId: deal.id } });
    expect(acts.map((a) => a.body)).toEqual(['Called them']);
  });

  it('a normal move with a note keeps the "Stage changed" note', async () => {
    await t.patch(`/api/deals/${deal.id}/stage`, rep, { stage: 'IN_DISCUSSION', note: 'Replied' }).expect(200);
    const acts = await t.prisma.activity.findMany({ where: { dealId: deal.id } });
    expect(acts[0].body).toBe('Stage changed from New opportunity to In discussion: Replied');
  });

  it('another rep still gets 404', async () => {
    const other = await t.makeUser('other@test.local');
    await t.patch(`/api/deals/${deal.id}/stage`, other, { stage: 'WON' }).expect(404);
  });
});
