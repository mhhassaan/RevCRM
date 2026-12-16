import { PrismaClient } from '@prisma/client';
import { AUTOMATION_RULES, RULE_KEYS, RuleKey } from '../src/automation/automation-rules';

/**
 * AutomationRule rows are configuration (the migration inserts them), so specs never delete them.
 * A spec that changes them calls resetAutomationRules() in afterAll (and afterEach if it edits per test).
 */
export async function setAutomationRule(prisma: PrismaClient, key: RuleKey, data: { enabled?: boolean; dueInDays?: number }) {
  await prisma.automationRule.update({ where: { key }, data });
}

/** Switch rules off for a spec that is about something else. */
export async function disableAutomationRules(prisma: PrismaClient, keys: RuleKey[]) {
  await prisma.automationRule.updateMany({ where: { key: { in: keys } }, data: { enabled: false } });
}

/** Back to the shipped defaults: all on, default days, nobody as editor. */
export async function resetAutomationRules(prisma: PrismaClient) {
  for (const key of RULE_KEYS) {
    const defaults = { enabled: true, dueInDays: AUTOMATION_RULES[key].defaultDueInDays, updatedById: null };
    await prisma.automationRule.upsert({ where: { key }, create: { key, ...defaults }, update: defaults });
  }
}
