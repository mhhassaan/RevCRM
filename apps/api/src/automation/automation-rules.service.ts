import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AUTOMATION_RULES, effectiveSettings, isRuleKey, RULE_KEYS, RuleKey } from './automation-rules';
import { UpdateAutomationRuleDto } from './dto/update-automation-rule.dto';

const updatedBySelect = { select: { id: true, name: true } } as const;

type Stats = { runCount: number; lastRunAt: Date | null };

/** Reading and editing the settings of the built-in rules (the rules' behaviour is in AutomationService). */
@Injectable()
export class AutomationRulesService {
  constructor(private prisma: PrismaService) {}

  /** All rules in display order, with how often each ran (one groupBy on AutomationRun). */
  async list() {
    const [rows, runs] = await Promise.all([
      this.prisma.automationRule.findMany({ include: { updatedBy: updatedBySelect } }),
      this.prisma.automationRun.groupBy({ by: ['rule'], _count: { _all: true }, _max: { createdAt: true } }),
    ]);
    const stats = new Map<string, Stats>(runs.map((r) => [r.rule, { runCount: r._count._all, lastRunAt: r._max.createdAt }]));
    const byKey = new Map(rows.map((r) => [r.key, r]));
    return RULE_KEYS.map((key) => this.view(key, byKey.get(key) ?? null, stats.get(key)));
  }

  async update(key: string, dto: UpdateAutomationRuleDto, userId: string) {
    if (!isRuleKey(key)) throw new NotFoundException('Automation rule not found');
    if (dto.enabled === undefined && dto.dueInDays === undefined) {
      throw new BadRequestException('Send enabled and/or dueInDays');
    }
    const defaults = effectiveSettings(key, null);
    const row = await this.prisma.automationRule.upsert({
      where: { key },
      // A missing row is created from the code defaults plus the change
      create: { key, enabled: dto.enabled ?? defaults.enabled, dueInDays: dto.dueInDays ?? defaults.dueInDays, updatedById: userId },
      update: { enabled: dto.enabled, dueInDays: dto.dueInDays, updatedById: userId },
      include: { updatedBy: updatedBySelect },
    });
    const run = await this.prisma.automationRun.aggregate({ where: { rule: key }, _count: { _all: true }, _max: { createdAt: true } });
    return this.view(key, row, { runCount: run._count._all, lastRunAt: run._max.createdAt });
  }

  private view(
    key: RuleKey,
    row: { enabled: boolean; dueInDays: number; updatedAt: Date; updatedBy: { id: string; name: string } | null } | null,
    stats: Stats | undefined,
  ) {
    const def = AUTOMATION_RULES[key];
    const { enabled, dueInDays } = effectiveSettings(key, row);
    return {
      key,
      name: def.name,
      trigger: def.trigger,
      action: def.action,
      enabled,
      dueInDays,
      defaultDueInDays: def.defaultDueInDays,
      updatedAt: row?.updatedAt ?? null,
      updatedBy: row?.updatedBy ?? null,
      runCount: stats?.runCount ?? 0,
      lastRunAt: stats?.lastRunAt ?? null,
    };
  }
}
