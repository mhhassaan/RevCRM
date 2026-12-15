import { BadRequestException } from '@nestjs/common';
import { DealStage } from '@prisma/client';
import { computeStageChange, isClosedStage } from './deal-stage.rules';

const now = new Date('2026-01-15T10:00:00Z');

describe('computeStageChange', () => {
  it('sets closedAt when entering WON', () => {
    expect(computeStageChange(DealStage.NEGOTIATION, DealStage.WON, now)).toEqual({ closedAt: now });
  });

  it('sets closedAt when entering LOST', () => {
    expect(computeStageChange(DealStage.PROPOSAL, DealStage.LOST, now)).toEqual({ closedAt: now });
  });

  it('clears closedAt when a closed deal is reopened', () => {
    expect(computeStageChange(DealStage.WON, DealStage.IN_DISCUSSION, now)).toEqual({ closedAt: null });
    expect(computeStageChange(DealStage.LOST, DealStage.NEW_OPPORTUNITY, now)).toEqual({ closedAt: null });
  });

  it('keeps closedAt empty while moving between open stages (also backwards)', () => {
    expect(computeStageChange(DealStage.NEW_OPPORTUNITY, DealStage.PROPOSAL, now)).toEqual({ closedAt: null });
    expect(computeStageChange(DealStage.NEGOTIATION, DealStage.IN_DISCUSSION, now)).toEqual({ closedAt: null });
  });

  it('re-stamps closedAt when switching WON -> LOST', () => {
    expect(computeStageChange(DealStage.WON, DealStage.LOST, now)).toEqual({ closedAt: now });
  });

  it('handles creation (current = null), including deals created already closed', () => {
    expect(computeStageChange(null, DealStage.NEW_OPPORTUNITY, now)).toEqual({ closedAt: null });
    expect(computeStageChange(null, DealStage.WON, now)).toEqual({ closedAt: now });
  });

  it('rejects the same stage with a clear message', () => {
    expect(() => computeStageChange(DealStage.PROPOSAL, DealStage.PROPOSAL, now)).toThrow(BadRequestException);
    expect(() => computeStageChange(DealStage.PROPOSAL, DealStage.PROPOSAL, now)).toThrow('Deal is already in stage PROPOSAL');
  });

  it('isClosedStage is true only for WON and LOST', () => {
    expect(Object.values(DealStage).filter(isClosedStage)).toEqual([DealStage.WON, DealStage.LOST]);
  });
});
