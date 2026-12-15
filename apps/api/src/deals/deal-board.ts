import { DealStage } from '@prisma/client';

/** Column order = pipeline order. */
export const BOARD_STAGES: DealStage[] = [
  DealStage.NEW_OPPORTUNITY, DealStage.IN_DISCUSSION, DealStage.PROPOSAL,
  DealStage.NEGOTIATION, DealStage.WON, DealStage.LOST,
];
export const BOARD_CLOSED_STAGES: DealStage[] = [DealStage.WON, DealStage.LOST];
export const BOARD_OPEN_STAGES = BOARD_STAGES.filter((s) => !BOARD_CLOSED_STAGES.includes(s));

/** Cards per column: open stages show 50, Won / Lost show 20 (count/totalValue still cover the whole column). */
export const BOARD_OPEN_LIMIT = 50;
export const BOARD_CLOSED_LIMIT = 20;
/** Won / Lost columns only cover deals closed within this many days. */
export const BOARD_CLOSED_DAYS = 90;

export interface BoardCard {
  id: string;
  title: string;
  value: number;
  stage: DealStage;
  expectedCloseDate: Date | null;
  closedAt: Date | null;
  lead: { id: string; name: string };
  company: { id: string; name: string } | null;
  owner: { id: string; name: string };
}

export interface StageTotals {
  stage: DealStage;
  count: number;
  totalValue: number;
}

/** Start of the "recently closed" window. */
export function closedSince(now: Date): Date {
  return new Date(now.getTime() - BOARD_CLOSED_DAYS * 24 * 60 * 60 * 1000);
}

/**
 * Pure assembly of the board response: always all 6 columns in pipeline order, stages without
 * deals get count 0 / totalValue 0. `totals` are the aggregated numbers for the WHOLE column
 * (not only the cards returned); `cards` are the already-limited deals per stage.
 */
export function assembleBoard(totals: StageTotals[], cards: Partial<Record<DealStage, BoardCard[]>>) {
  const byStage = new Map(totals.map((t) => [t.stage, t]));
  return {
    columns: BOARD_STAGES.map((stage) => ({
      stage,
      count: byStage.get(stage)?.count ?? 0,
      totalValue: byStage.get(stage)?.totalValue ?? 0,
      deals: cards[stage] ?? [],
    })),
  };
}
