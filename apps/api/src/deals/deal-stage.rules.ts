import { BadRequestException } from '@nestjs/common';
import { DealStage } from '@prisma/client';

/** WON and LOST are the "closed" stages. */
export const isClosedStage = (stage: DealStage) => stage === DealStage.WON || stage === DealStage.LOST;

/**
 * Pure business rule for moving a deal between stages (no database access, easy to unit-test).
 *  - Moving to the stage it is already in is rejected (400). DealsService.changeStage answers a same-stage
 *    request itself (a no-op) and never gets here with equal stages; creating a deal passes `null`.
 *  - Entering WON/LOST stamps `closedAt = now`; moving to any open stage clears it (re-opened).
 *  - Any other move is allowed, including backwards: reps correct mistakes.
 * `current` is null when the deal is being created.
 * Returns the new `closedAt` value so the caller can save it in the same transaction as the history row.
 */
export function computeStageChange(
  current: DealStage | null,
  next: DealStage,
  now: Date = new Date(),
): { closedAt: Date | null } {
  if (current === next) throw new BadRequestException(`Deal is already in stage ${next}`);
  return { closedAt: isClosedStage(next) ? now : null };
}
