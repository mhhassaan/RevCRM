import { BadRequestException, Injectable } from '@nestjs/common';
import { DealStage, LeadStatus, Prisma, Role, TaskStatus } from '@prisma/client';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { NOT_ON_ARCHIVED_RECORD } from '../common/utils/task-scope';
import { addDays, getAppTimeZone, todayIn, zonedDayStartUtc } from '../common/utils/timezone';
import { DateRange, resolveDateRange } from './date-range';
import { DashboardQueryDto } from './dto/dashboard-query.dto';
import { DashboardSummaryDto, RepSummaryDto } from './dto/dashboard-summary.dto';
import { DashboardTrendsDto } from './dto/dashboard-trends.dto';
import { buildBuckets } from './trends';

/*
 * Which numbers depend on the selected date range?
 *
 *  RANGE-BASED (use the date filter)       | SNAPSHOT (state right now, ignore the filter)
 *  ----------------------------------------|----------------------------------------------
 *  leads.newInRange   (createdAt)          | leads.total / leads.byStatus
 *  deals.wonCount/wonValue (closedAt)      | deals.openCount / openValue / byStage
 *  deals.lostCount, deals.winRate          | tasks.pending / overdue / dueToday
 *  tasks.completedInRange (completedAt)    | reps: leads, openDeals, openValue, pending/overdueTasks
 *  reps[].wonValue
 *
 * Why: "how many leads are in each status" and "what is in the pipeline" only make sense as of
 * today, whereas "what did we win" is a question about a period.
 * All numbers are computed by the database (count / groupBy / aggregate); archived leads and deals
 * are always excluded, and so are pending tasks linked to an archived lead or deal (open work nobody can act on).
 * Won deals of an archived lead still count in won revenue: archiving a lead does not rewrite what was won.
 * "Days" are local days of the workspace time zone, APP_TIMEZONE (see date-range.ts).
 */

const OPEN_STAGES = [DealStage.NEW_OPPORTUNITY, DealStage.IN_DISCUSSION, DealStage.PROPOSAL, DealStage.NEGOTIATION];
const money = (v: Prisma.Decimal | number | null | undefined) => Math.round(Number(v ?? 0) * 100) / 100;

@Injectable()
export class DashboardService {
  constructor(private prisma: PrismaService) {}

  async summary(q: DashboardQueryDto, user: AuthUser): Promise<DashboardSummaryDto> {
    const range = resolveDateRange(q.from, q.to);
    const now = new Date();
    const isAdmin = user.role === Role.ADMIN;

    // Reps are always forced to themselves (a foreign ownerId is silently ignored);
    // an admin sees everything unless they pick one rep.
    const ownerId = isAdmin ? q.ownerId : user.id;
    // The owner check runs concurrently with the summaries (it throws before anything is returned)
    const ownerCheck = isAdmin && ownerId ? this.prisma.user.findUnique({ where: { id: ownerId } }) : true;

    const [owner, leads, deals, tasks, reps] = await Promise.all([
      ownerCheck,
      this.leadsSummary(ownerId, range),
      this.dealsSummary(ownerId, range),
      this.tasksSummary(ownerId, range, now),
      this.repsSummary(ownerId, range, now),
    ]);
    if (!owner) throw new BadRequestException('User not found');
    return {
      range: { from: range.from, to: range.to },
      scope: !isAdmin ? 'personal' : ownerId ? 'owner' : 'all',
      ownerId: ownerId ?? null,
      leads, deals, tasks, reps,
    };
  }

  /**
   * Sales trend: the same range, scoping and archived rules as summary(), bucketed by day/week/month.
   * Two raw queries (leads by createdAt; won + lost deals by closedAt), grouped with date_trunc on the
   * timestamps converted from UTC to the workspace time zone (APP_TIMEZONE), then merged into a zero-filled list of buckets. Sum of wonValue == summary().deals.wonValue.
   */
  async trends(q: DashboardQueryDto, user: AuthUser): Promise<DashboardTrendsDto> {
    const range = resolveDateRange(q.from, q.to);
    const { bucket, slots } = buildBuckets(range);
    const isAdmin = user.role === Role.ADMIN;
    const ownerId = isAdmin ? q.ownerId : user.id;
    if (isAdmin && ownerId && !(await this.prisma.user.findUnique({ where: { id: ownerId } }))) {
      throw new BadRequestException('User not found');
    }
    const owner = ownerId ? Prisma.sql`AND "ownerId" = ${ownerId}::uuid` : Prisma.empty;
    // The columns are timestamp(3) WITHOUT time zone and hold UTC: tag them as UTC, move to the workspace zone, then truncate
    const tz = getAppTimeZone();

    const [leadRows, dealRows] = await Promise.all([
      this.prisma.$queryRaw<{ bucket: string; n: number }[]>`
        SELECT to_char(date_trunc(${bucket}, ("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz}), 'YYYY-MM-DD') AS bucket, COUNT(*)::int AS n
        FROM "Lead"
        WHERE "archivedAt" IS NULL ${owner}
          AND "createdAt" >= ${range.start} AND "createdAt" < ${range.endExclusive}
        GROUP BY 1`,
      this.prisma.$queryRaw<{ bucket: string; won: number; value: string; lost: number }[]>`
        SELECT to_char(date_trunc(${bucket}, ("closedAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz}), 'YYYY-MM-DD') AS bucket,
               COUNT(*) FILTER (WHERE "stage" = 'WON')::int AS won,
               COALESCE(SUM("value") FILTER (WHERE "stage" = 'WON'), 0)::text AS value,
               COUNT(*) FILTER (WHERE "stage" = 'LOST')::int AS lost
        FROM "Deal"
        WHERE "archivedAt" IS NULL ${owner} AND "stage" IN ('WON', 'LOST')
          AND "closedAt" >= ${range.start} AND "closedAt" < ${range.endExclusive}
        GROUP BY 1`,
    ]);
    const leads = new Map(leadRows.map((r) => [r.bucket, r.n]));
    const deals = new Map(dealRows.map((r) => [r.bucket, r]));
    return {
      bucket,
      points: slots.map((s) => ({
        start: s.start, end: s.end,
        newLeads: leads.get(s.key) ?? 0,
        wonCount: deals.get(s.key)?.won ?? 0,
        wonValue: money(Number(deals.get(s.key)?.value ?? 0)),
        lostCount: deals.get(s.key)?.lost ?? 0,
      })),
    };
  }

  // ---- where-fragments: who owns the rows + "not archived" ----
  private leadWhere(ownerId?: string): Prisma.LeadWhereInput {
    return { archivedAt: null, ...(ownerId && { ownerId }) };
  }
  private dealWhere(ownerId?: string): Prisma.DealWhereInput {
    return { archivedAt: null, ...(ownerId && { ownerId }) };
  }
  private taskWhere(ownerId?: string): Prisma.TaskWhereInput {
    return ownerId ? { assigneeId: ownerId } : {};
  }

  private async leadsSummary(ownerId: string | undefined, range: DateRange) {
    const [groups, newInRange] = await Promise.all([
      this.prisma.lead.groupBy({ by: ['status'], where: this.leadWhere(ownerId), _count: { _all: true } }),
      this.prisma.lead.count({ where: { ...this.leadWhere(ownerId), createdAt: { gte: range.start, lt: range.endExclusive } } }),
    ]);
    // Start every status at 0 so the client never has to handle a missing key
    const byStatus = Object.fromEntries(Object.values(LeadStatus).map((s) => [s, 0])) as Record<LeadStatus, number>;
    for (const g of groups) byStatus[g.status] = g._count._all;
    const total = Object.values(byStatus).reduce((a, b) => a + b, 0);
    return { total, byStatus, newInRange };
  }

  private async dealsSummary(ownerId: string | undefined, range: DateRange) {
    const closedInRange = { closedAt: { gte: range.start, lt: range.endExclusive } };
    const [open, won, lostCount] = await Promise.all([
      this.prisma.deal.groupBy({
        by: ['stage'], where: { ...this.dealWhere(ownerId), stage: { in: OPEN_STAGES } },
        _count: { _all: true }, _sum: { value: true },
      }),
      this.prisma.deal.aggregate({
        where: { ...this.dealWhere(ownerId), stage: DealStage.WON, ...closedInRange },
        _count: { _all: true }, _sum: { value: true },
      }),
      this.prisma.deal.count({ where: { ...this.dealWhere(ownerId), stage: DealStage.LOST, ...closedInRange } }),
    ]);
    // `open` has at most 4 rows (one per stage); keep stages in pipeline order and fill gaps with 0
    const byStage = OPEN_STAGES.map((stage) => {
      const g = open.find((o) => o.stage === stage);
      return { stage, count: g?._count._all ?? 0, value: money(g?._sum.value) };
    });
    const wonCount = won._count._all;
    return {
      openCount: byStage.reduce((a, s) => a + s.count, 0),
      openValue: money(byStage.reduce((a, s) => a + s.value, 0)),
      byStage,
      wonCount,
      wonValue: money(won._sum.value),
      lostCount,
      winRate: wonCount + lostCount === 0 ? null : wonCount / (wonCount + lostCount),
    };
  }

  private async tasksSummary(ownerId: string | undefined, range: DateRange, now: Date) {
    const pending = { ...this.taskWhere(ownerId), status: TaskStatus.PENDING, ...NOT_ON_ARCHIVED_RECORD };
    const today = todayIn(getAppTimeZone(), now);
    const startOfToday = zonedDayStartUtc(today);
    const startOfTomorrow = zonedDayStartUtc(addDays(today, 1));
    const [pendingCount, overdue, dueToday, completedInRange] = await Promise.all([
      this.prisma.task.count({ where: pending }),
      this.prisma.task.count({ where: { ...pending, dueDate: { lt: now } } }),
      this.prisma.task.count({ where: { ...pending, dueDate: { gte: startOfToday, lt: startOfTomorrow } } }),
      this.prisma.task.count({
        where: { ...this.taskWhere(ownerId), status: TaskStatus.COMPLETED, completedAt: { gte: range.start, lt: range.endExclusive } },
      }),
    ]);
    return { pending: pendingCount, overdue, dueToday, completedInRange };
  }

  /** One row per sales rep (admin) or just the caller / chosen owner. Each metric is one groupBy by owner. */
  private async repsSummary(ownerId: string | undefined, range: DateRange, now: Date): Promise<RepSummaryDto[]> {
    const closedInRange = { closedAt: { gte: range.start, lt: range.endExclusive } };
    const pendingTasks = { ...this.taskWhere(ownerId), status: TaskStatus.PENDING, ...NOT_ON_ARCHIVED_RECORD };
    const [leads, open, won, pending, overdue] = await Promise.all([
      this.prisma.lead.groupBy({ by: ['ownerId'], where: this.leadWhere(ownerId), _count: { _all: true } }),
      this.prisma.deal.groupBy({
        by: ['ownerId'], where: { ...this.dealWhere(ownerId), stage: { in: OPEN_STAGES } },
        _count: { _all: true }, _sum: { value: true },
      }),
      this.prisma.deal.groupBy({
        by: ['ownerId'], where: { ...this.dealWhere(ownerId), stage: DealStage.WON, ...closedInRange }, _sum: { value: true },
      }),
      this.prisma.task.groupBy({ by: ['assigneeId'], where: pendingTasks, _count: { _all: true } }),
      this.prisma.task.groupBy({ by: ['assigneeId'], where: { ...pendingTasks, dueDate: { lt: now } }, _count: { _all: true } }),
    ]);

    // Rows to show: for a single owner just them; otherwise every sales rep plus anyone who owns data
    const dataIds = new Set<string>([
      ...leads.flatMap((g) => (g.ownerId ? [g.ownerId] : [])),
      ...open.map((g) => g.ownerId), ...won.map((g) => g.ownerId),
      ...pending.map((g) => g.assigneeId), ...overdue.map((g) => g.assigneeId),
    ]);
    const users = await this.prisma.user.findMany({
      where: ownerId ? { id: ownerId } : { OR: [{ role: Role.SALES_REP }, { id: { in: [...dataIds] } }] },
      select: { id: true, name: true, isActive: true },
      orderBy: { name: 'asc' },
    });

    const rows: RepSummaryDto[] = users.map((u) => ({
      userId: u.id, name: u.name, isActive: u.isActive,
      leads: leads.find((g) => g.ownerId === u.id)?._count._all ?? 0,
      openDeals: open.find((g) => g.ownerId === u.id)?._count._all ?? 0,
      openValue: money(open.find((g) => g.ownerId === u.id)?._sum.value),
      wonValue: money(won.find((g) => g.ownerId === u.id)?._sum.value),
      pendingTasks: pending.find((g) => g.assigneeId === u.id)?._count._all ?? 0,
      overdueTasks: overdue.find((g) => g.assigneeId === u.id)?._count._all ?? 0,
    }));

    // Leads without an owner belong to nobody; show them as an "Unassigned" row (overall view only)
    const unassigned = leads.find((g) => g.ownerId === null)?._count._all ?? 0;
    if (!ownerId && unassigned > 0) {
      rows.push({ userId: null, name: 'Unassigned', isActive: true, leads: unassigned, openDeals: 0, openValue: 0, wonValue: 0, pendingTasks: 0, overdueTasks: 0 });
    }
    return rows;
  }
}
