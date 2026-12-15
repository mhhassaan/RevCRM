import { LeadSource, LeadStatus, Priority } from '@prisma/client';

export type ScoreBand = 'HOT' | 'WARM' | 'COLD';
export interface ScoreFactor { label: string; points: number }
export interface LeadScore { score: number; band: ScoreBand; factors: ScoreFactor[] }

/** Everything the score needs, already reduced to plain numbers (see LeadsService for how it is loaded). */
export interface LeadScoreInput {
  status: LeadStatus;
  priority: Priority;
  source: LeadSource;
  createdAt: Date;
  /** Activities logged on the lead in the 14 days before `now`. */
  activitiesLast14Days: number;
  /** True when at least one activity was logged in the 30 days before `now`. */
  hasActivityLast30Days: boolean;
  openDealCount: number;
  openDealValue: number;
  /** Pending tasks on the lead whose due date has passed. */
  overdueTaskCount: number;
}

const DAY = 86_400_000;
export const STATUS_POINTS: Record<LeadStatus, number> = { NEW: 10, CONTACTED: 20, QUALIFIED: 30, CONVERTED: 35, LOST: 0 };
export const PRIORITY_POINTS: Record<Priority, number> = { HIGH: 15, MEDIUM: 8, LOW: 0 };
export const SOURCE_POINTS: Record<LeadSource, number> = { REFERRAL: 10, WEBSITE: 6, SOCIAL_MEDIA: 4, OTHER: 2 };
const STATUS_NAME: Record<LeadStatus, string> = { NEW: 'New', CONTACTED: 'Contacted', QUALIFIED: 'Qualified', CONVERTED: 'Converted', LOST: 'Lost' };
const PRIORITY_NAME: Record<Priority, string> = { HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' };
const SOURCE_NAME: Record<LeadSource, string> = { REFERRAL: 'Referral', WEBSITE: 'Website', SOCIAL_MEDIA: 'Social media', OTHER: 'Other' };

export const ACTIVITY_POINTS_EACH = 4;
export const ACTIVITY_POINTS_MAX = 16;
export const OPEN_DEAL_POINTS = 10;
export const BIG_DEAL_BONUS = 5;
export const BIG_DEAL_VALUE = 25_000;
export const OVERDUE_TASK_PENALTY_EACH = 5;
export const OVERDUE_TASK_PENALTY_MAX = 15;
export const INACTIVE_PENALTY = 10;
export const HOT_FROM = 70;
export const WARM_FROM = 40;

const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function scoreBand(score: number): ScoreBand {
  return score >= HOT_FROM ? 'HOT' : score >= WARM_FROM ? 'WARM' : 'COLD';
}

/** Pure: same input and `now` always give the same score. No AI, only CRM data. */
export function scoreLead(input: LeadScoreInput, now: Date = new Date()): LeadScore {
  if (input.status === 'LOST') return { score: 0, band: 'COLD', factors: [{ label: 'Lead is lost', points: 0 }] };

  const factors: ScoreFactor[] = [];
  const add = (label: string, points: number) => { if (points !== 0) factors.push({ label, points }); };

  add(`Status ${STATUS_NAME[input.status]}`, STATUS_POINTS[input.status]);
  add(`${PRIORITY_NAME[input.priority]} priority`, PRIORITY_POINTS[input.priority]);
  add(`${SOURCE_NAME[input.source]} source`, SOURCE_POINTS[input.source]);

  if (input.activitiesLast14Days > 0) {
    add(
      `${plural(input.activitiesLast14Days, 'activity', 'activities')} in the last 14 days`,
      Math.min(input.activitiesLast14Days * ACTIVITY_POINTS_EACH, ACTIVITY_POINTS_MAX),
    );
  }

  if (input.openDealCount > 0) {
    const big = input.openDealValue >= BIG_DEAL_VALUE;
    const what = input.openDealCount === 1 ? 'Open deal' : `${input.openDealCount} open deals`;
    add(`${what} worth ${money(input.openDealValue)}`, OPEN_DEAL_POINTS + (big ? BIG_DEAL_BONUS : 0));
  }

  if (input.overdueTaskCount > 0) {
    add(
      plural(input.overdueTaskCount, 'overdue task', 'overdue tasks'),
      -Math.min(input.overdueTaskCount * OVERDUE_TASK_PENALTY_EACH, OVERDUE_TASK_PENALTY_MAX),
    );
  }

  const olderThan30Days = now.getTime() - input.createdAt.getTime() >= 30 * DAY;
  if (!input.hasActivityLast30Days && olderThan30Days) add('No activity for 30+ days', -INACTIVE_PENALTY);

  const total = factors.reduce((s, f) => s + f.points, 0);
  const score = Math.max(0, Math.min(100, total));
  return { score, band: scoreBand(score), factors };
}
