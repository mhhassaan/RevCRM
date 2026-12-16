import {
  AUTOMATION_RULES, dueDateIn, effectiveSettings, isRuleKey, MAX_DUE_DAYS, MIN_DUE_DAYS, RULE_KEYS,
  RULE_DEAL_WON_KICKOFF,
} from './automation-rules';

describe('automation rules definitions', () => {
  it('has the four built-in rules with defaults inside the allowed range', () => {
    expect(RULE_KEYS).toHaveLength(4);
    for (const key of RULE_KEYS) {
      const d = AUTOMATION_RULES[key];
      expect(d.defaultDueInDays).toBeGreaterThanOrEqual(MIN_DUE_DAYS);
      expect(d.defaultDueInDays).toBeLessThanOrEqual(MAX_DUE_DAYS);
      expect(d.name && d.trigger && d.action && d.notificationBody).toBeTruthy();
    }
  });

  it('isRuleKey only accepts own keys (not prototype properties)', () => {
    expect(isRuleKey('DEAL_WON_KICKOFF')).toBe(true);
    expect(isRuleKey('NOPE')).toBe(false);
    expect(isRuleKey('toString')).toBe(false);
    expect(isRuleKey('__proto__')).toBe(false);
  });

  it('dueDateIn adds whole days', () => {
    expect(dueDateIn(3, 1_000_000).getTime()).toBe(1_000_000 + 3 * 86_400_000);
  });

  it('effectiveSettings uses the row, or the code default when the row is missing', () => {
    expect(effectiveSettings(RULE_DEAL_WON_KICKOFF, { enabled: false, dueInDays: 9 })).toEqual({ enabled: false, dueInDays: 9 });
    expect(effectiveSettings(RULE_DEAL_WON_KICKOFF, null)).toEqual({ enabled: true, dueInDays: 1 });
    expect(effectiveSettings(RULE_DEAL_WON_KICKOFF, undefined)).toEqual({ enabled: true, dueInDays: 1 });
  });
});
