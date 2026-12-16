import { dateOnly } from "./format";
import type { BoardColumn, DealStage } from "./types";

export const isClosedStage = (s: DealStage) => s === "WON" || s === "LOST";

/**
 * Optimistic move: take the card out of its column and put it at the top of the target column,
 * adjusting count and total of both. closedAt follows the API rule (set when entering Won/Lost,
 * cleared otherwise); the real values arrive with the reload that follows a successful save.
 */
export function moveCard(columns: BoardColumn[], dealId: string, to: DealStage): BoardColumn[] {
  const card = columns.flatMap((c) => c.deals).find((d) => d.id === dealId);
  if (!card || card.stage === to) return columns;
  const moved = { ...card, stage: to, closedAt: isClosedStage(to) ? new Date().toISOString() : null };
  return columns.map((c) => {
    if (c.stage === card.stage) {
      return { ...c, count: Math.max(0, c.count - 1), totalValue: Math.max(0, c.totalValue - card.value), deals: c.deals.filter((d) => d.id !== dealId) };
    }
    if (c.stage === to) {
      return { ...c, count: c.count + 1, totalValue: c.totalValue + card.value, deals: [moved, ...c.deals] };
    }
    return c;
  });
}

/** A deal is "overdue" when it is still open and its expected close date is in the past (date only, local day). */
export function isCloseOverdue(stage: DealStage, expectedCloseDate: string | null, now = new Date()): boolean {
  if (!expectedCloseDate || isClosedStage(stage)) return false;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return new Date(dateOnly(expectedCloseDate)).getTime() < startOfToday;
}

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
