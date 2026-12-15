/**
 * The built-in automation rules. Keys are stable strings (stored in AutomationRun.rule and
 * AutomationRule.key). Names and descriptions live here, only the settings (on/off, due days)
 * live in the database. The migration inserts one row per key with these defaults.
 */
export const RULE_LEAD_QUALIFIED_FOLLOW_UP = 'LEAD_QUALIFIED_FOLLOW_UP';
export const RULE_LEAD_CREATED_FIRST_CONTACT = 'LEAD_CREATED_FIRST_CONTACT';
export const RULE_DEAL_PROPOSAL_FOLLOW_UP = 'DEAL_PROPOSAL_FOLLOW_UP';
export const RULE_DEAL_WON_KICKOFF = 'DEAL_WON_KICKOFF';

export type RuleKey =
  | typeof RULE_LEAD_QUALIFIED_FOLLOW_UP
  | typeof RULE_LEAD_CREATED_FIRST_CONTACT
  | typeof RULE_DEAL_PROPOSAL_FOLLOW_UP
  | typeof RULE_DEAL_WON_KICKOFF;

export interface RuleDefinition {
  name: string;
  /** "When ..." sentence (the event). */
  trigger: string;
  /** What the rule does. */
  action: string;
  defaultDueInDays: number;
  /** Body of the in-app notification sent to the assignee. */
  notificationBody: string;
}

/** Display order of the list. */
export const AUTOMATION_RULES: Record<RuleKey, RuleDefinition> = {
  [RULE_LEAD_CREATED_FIRST_CONTACT]: {
    name: 'First contact',
    trigger: 'A lead is created (form or CSV import)',
    action: 'Create a first-contact task for the lead',
    defaultDueInDays: 1,
    notificationBody: 'Created automatically when the lead was created.',
  },
  [RULE_LEAD_QUALIFIED_FOLLOW_UP]: {
    name: 'Qualified lead follow-up',
    trigger: 'A lead becomes Qualified',
    action: 'Create a follow-up task for the lead',
    defaultDueInDays: 2,
    notificationBody: 'Created automatically when the lead was qualified.',
  },
  [RULE_DEAL_PROPOSAL_FOLLOW_UP]: {
    name: 'Proposal follow-up',
    trigger: 'A deal moves to Proposal',
    action: 'Create a follow-up task for the deal',
    defaultDueInDays: 3,
    notificationBody: 'Created automatically when the deal moved to Proposal.',
  },
  [RULE_DEAL_WON_KICKOFF]: {
    name: 'Won deal kick-off',
    trigger: 'A deal moves to Won',
    action: 'Create a kick-off task for the deal and mark its lead Converted',
    defaultDueInDays: 1,
    notificationBody: 'Created automatically when the deal was won.',
  },
};

export const RULE_KEYS = Object.keys(AUTOMATION_RULES) as RuleKey[];

export const isRuleKey = (key: string): key is RuleKey => Object.prototype.hasOwnProperty.call(AUTOMATION_RULES, key);

export const MIN_DUE_DAYS = 1;
export const MAX_DUE_DAYS = 30;

const DAY_MS = 86_400_000;

/** Due date of an automation task: `days` full days after `now`. */
export const dueDateIn = (days: number, now: number = Date.now()): Date => new Date(now + days * DAY_MS);

/**
 * The settings in force for a rule. A missing row (should not happen: the migration inserts all
 * of them) counts as the code default: enabled, default days.
 */
export function effectiveSettings(key: RuleKey, row: { enabled: boolean; dueInDays: number } | null | undefined) {
  return {
    enabled: row?.enabled ?? true,
    dueInDays: row?.dueInDays ?? AUTOMATION_RULES[key].defaultDueInDays,
  };
}
