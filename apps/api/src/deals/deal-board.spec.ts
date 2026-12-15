import { DealStage } from '@prisma/client';
import { assembleBoard, BoardCard, BOARD_STAGES, closedSince } from './deal-board';

const card = (id: string, stage: DealStage): BoardCard => ({
  id, title: id, value: 10, stage, expectedCloseDate: null, closedAt: null,
  lead: { id: 'l', name: 'Lead' }, company: null, owner: { id: 'o', name: 'Owner' },
});

describe('assembleBoard', () => {
  it('always returns all 6 columns in pipeline order, empty ones zero-filled', () => {
    const board = assembleBoard([], {});
    expect(board.columns.map((c) => c.stage)).toEqual(BOARD_STAGES);
    expect(board.columns.map((c) => c.stage)).toEqual(['NEW_OPPORTUNITY', 'IN_DISCUSSION', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST']);
    expect(board.columns.every((c) => c.count === 0 && c.totalValue === 0 && c.deals.length === 0)).toBe(true);
  });

  it('merges totals and cards by stage regardless of input order', () => {
    const board = assembleBoard(
      [{ stage: 'WON', count: 3, totalValue: 300 }, { stage: 'PROPOSAL', count: 70, totalValue: 7000 }],
      { PROPOSAL: [card('a', 'PROPOSAL')] },
    );
    const proposal = board.columns[2];
    expect(proposal).toMatchObject({ stage: 'PROPOSAL', count: 70, totalValue: 7000 });
    expect(proposal.deals).toHaveLength(1); // count covers the column, cards only what was fetched
    expect(board.columns[4]).toMatchObject({ stage: 'WON', count: 3, totalValue: 300, deals: [] });
  });
});

describe('closedSince', () => {
  it('is 90 days before now', () => {
    expect(closedSince(new Date('2026-04-01T00:00:00Z')).toISOString()).toBe('2026-01-01T00:00:00.000Z');
  });
});
