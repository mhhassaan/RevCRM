"use client";
import Link from "next/link";
import { Suspense, useState, type FormEvent } from "react";
import { faRotate } from "@fortawesome/free-solid-svg-icons";
import { useCurrentUser } from "@/components/AppShell";
import { Page } from "@/components/Page";
import { PageHeader } from "@/components/PageHeader";
import { Alert, Button, buttonClass, Card, Dot, EmptyState, Popover, Segmented, Select, Input, Skeleton, Table, TBody, Td, Th, THead, useToast } from "@/components/ui";
import { BarChart, compactCount, compactMoney, type BarDatum } from "@/components/charts";
import { api } from "@/lib/api";
import { errText } from "@/lib/errors";
import { ACTIVITY_LABEL, addDays, formatDay, formatMoney, formatRelative, plural, STAGE_COLOR, STAGE_LABEL, STATUS_COLOR, STATUS_LABEL, zonedDay } from "@/lib/format";
import { notifyTasksChanged, useApi, useUrlState } from "@/lib/hooks";
import type { DashboardSummary, DashboardTrends, LeadStatus, Paginated, RecentActivity, Task, UserOption } from "@/lib/types";

// useSearchParams needs a Suspense boundary in the App Router
export default function DashboardPage() {
  return (
    <Suspense fallback={<Page><DashboardSkeleton /></Page>}>
      <Dashboard />
    </Suspense>
  );
}

// ---------- date range presets (local days of the workspace time zone, same as the API) ----------
type Preset = "7d" | "30d" | "90d" | "month" | "custom";
const PRESETS: { value: Preset; label: string }[] = [
  { value: "7d", label: "7d" },
  { value: "30d", label: "30d" },
  { value: "90d", label: "90d" },
  { value: "month", label: "This month" },
];
const isValidDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/** from/to (YYYY-MM-DD) for a preset. "to" is always today in the workspace zone; N days back counts today. */
function presetRange(preset: string, timeZone?: string): { from: string; to: string } {
  const to = zonedDay(new Date(), timeZone);
  if (preset === "month") return { from: `${to.slice(0, 8)}01`, to };
  const days = preset === "7d" ? 7 : preset === "90d" ? 90 : 30;
  return { from: addDays(to, -(days - 1)), to };
}

/** "2025-06-01" -> "Jun 1" (or with year) without time zone shifting. */
const showDay = (s: string, year = false) =>
  new Date(`${s}T00:00:00Z`).toLocaleDateString(undefined, { ...(year ? { year: "numeric" } : {}), month: "short", day: "numeric", timeZone: "UTC" });

const percent = (r: number | null) => (r === null ? "None" : `${Math.round(r * 100)}%`);

function Dashboard() {
  const me = useCurrentUser();
  const toast = useToast();
  const isAdmin = me.role === "ADMIN";
  // Days are counted in me.timeZone (APP_TIMEZONE, else this browser's zone); name it only when it differs from the browser's
  const zoneDiffers = !!me.timeZone && me.timeZone !== Intl.DateTimeFormat().resolvedOptions().timeZone;
  const url = useUrlState();

  const rawPreset = url.get("preset");
  const preset: Preset = ([...PRESETS.map((p) => p.value), "custom"] as string[]).includes(rawPreset) ? (rawPreset as Preset) : "30d";
  const range = preset === "custom" ? { from: url.get("from"), to: url.get("to") } : presetRange(preset, me.timeZone);
  // Do not call the API for half-typed / inverted custom ranges; show a hint instead
  const rangeError =
    preset !== "custom" ? null
    : !isValidDay(range.from) || !isValidDay(range.to) ? "Pick a start and an end date."
    : range.from > range.to ? "The start date must be on or before the end date."
    : null;
  const ownerId = isAdmin ? url.get("ownerId") : "";

  const summary = useApi<DashboardSummary>(rangeError ? null : "/dashboard/summary", { from: range.from, to: range.to, ownerId });
  const trends = useApi<DashboardTrends>(rangeError ? null : "/dashboard/trends", { from: range.from, to: range.to, ownerId });
  const due = useApi<Paginated<Task>>("/tasks", { view: "all", status: "PENDING", sortBy: "dueDate", sortOrder: "asc", pageSize: 6, assigneeId: ownerId });
  const users = useApi<UserOption[]>(isAdmin ? "/users/options" : null);

  function pickPreset(value: Preset) {
    // Custom starts from the range on screen so the inputs are never empty
    if (value === "custom") url.set({ preset: "custom", from: range.from, to: range.to });
    else url.set({ preset: value === "30d" ? "" : value, from: "", to: "" });
  }

  async function setTaskStatus(task: Task, status: "COMPLETED" | "PENDING", message: string) {
    try {
      await api(`/tasks/${task.id}`, { method: "PATCH", body: { status } });
      due.reload();
      summary.reload();
      notifyTasksChanged();
      toast(message, status === "COMPLETED" ? { action: { label: "Undo", onClick: () => setTaskStatus(task, "PENDING", "Task reopened") } } : undefined);
    } catch (e) {
      toast(errText(e));
    }
  }

  const d = summary.data;
  return (
    <Page>
      <PageHeader title="Dashboard" actions={<Link href="/leads?new=1" className={buttonClass("primary")}>New lead</Link>} />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Segmented
          size="lg"
          aria-label="Date range"
          value={preset}
          onChange={pickPreset}
          options={[
            ...PRESETS,
            {
              value: "custom" as Preset,
              label: "Custom",
              wrap: (button) => (
                <Popover trigger={button} className="w-[260px] p-3">
                  {({ close }) => <CustomRange from={range.from} to={range.to} onCancel={close} onApply={(from, to) => { close(); url.set({ preset: "custom", from, to }); }} />}
                </Popover>
              ),
            },
          ]}
        />
        {!rangeError && (
          <span className="text-xs text-slate-500">
            {showDay(range.from)} to {showDay(range.to)}
            {zoneDiffers && `, ${me.timeZone} time`}
          </span>
        )}
        {isAdmin && (
          <div className="ml-auto w-44">
            <Select
              aria-label="Sales rep"
              value={ownerId}
              onChange={(e) => url.set({ ownerId: e.target.value })}
              options={[{ value: "", label: "All reps" }, ...(users.data ?? []).filter((u) => u.role === "SALES_REP").map((u) => ({ value: u.id, label: u.name }))]}
            />
          </div>
        )}
      </div>

      {rangeError && <Alert>{rangeError}</Alert>}
      {summary.error && (
        <div className="space-y-2">
          <Alert>{summary.error}</Alert>
          <Button variant="secondary" size="sm" onClick={summary.reload} icon={faRotate}>Try again</Button>
        </div>
      )}
      {summary.loading && !d && !rangeError && !summary.error && <DashboardSkeleton />}

      {d && (
        <div aria-busy={summary.loading} className="space-y-3">
          <Kpis d={d} range={range} />
          <TrendPanels trends={trends.data} loading={trends.loading} error={trends.error} onRetry={trends.reload} wonValue={d.deals.wonValue} wonCount={d.deals.wonCount} newLeads={d.leads.newInRange} />
          {/* Rows of equal-height panels (*:h-full), so no panel leaves a hole beside a shorter one */}
          <div className="grid gap-3 *:h-full lg:grid-cols-3">
            <PipelineByStage d={d} />
            <LeadsByStatus d={d} />
            <TasksDue tasks={due.data?.data ?? []} total={d.tasks.pending} overdue={d.tasks.overdue} loading={due.loading && !due.data} onComplete={(t) => setTaskStatus(t, "COMPLETED", "Task completed")} />
          </div>
          <div className="grid gap-3 *:h-full lg:grid-cols-3">
            {isAdmin && <div className="lg:col-span-2"><RepTable d={d} /></div>}
            <div className={isAdmin ? "" : "lg:col-span-3"}><RecentActivityPanel compact={isAdmin} /></div>
          </div>
        </div>
      )}
    </Page>
  );
}

function CustomRange({ from, to, onApply, onCancel }: { from: string; to: string; onApply: (from: string, to: string) => void; onCancel: () => void }) {
  const [f, setF] = useState(isValidDay(from) ? from : "");
  const [t, setT] = useState(isValidDay(to) ? to : "");
  const bad = !!f && !!t && f > t;
  function submit(e: FormEvent) {
    e.preventDefault();
    if (f && t && !bad) onApply(f, t);
  }
  return (
    <form onSubmit={submit} className="space-y-2.5" noValidate>
      <Input label="From" type="date" value={f} onChange={(e) => setF(e.target.value)} />
      <Input label="To" type="date" value={t} onChange={(e) => setT(e.target.value)} error={bad ? "Start date must be before the end date." : null} />
      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="secondary" size="sm" onClick={onCancel}>Cancel</Button>
        <Button type="submit" size="sm" disabled={!f || !t || bad}>Apply</Button>
      </div>
    </form>
  );
}

// ---------- KPI grid: 8 cells in one bordered panel ----------
function Kpi({ title, value, sub, warn }: { title: string; value: string | number; sub: string; warn?: boolean }) {
  return (
    <div className="bg-white px-3.5 py-[11px]">
      <p className="text-xs text-slate-500">{title}</p>
      <p className={`mt-0.5 text-[22px] font-semibold leading-[1.2] tracking-[-0.02em] max-[1320px]:text-xl ${warn ? "text-warn" : ""}`}>{value}</p>
      <p className="truncate text-[11.5px] text-slate-400">{sub}</p>
    </div>
  );
}

function Kpis({ d, range }: { d: DashboardSummary; range: { from: string; to: string } }) {
  const open = d.leads.byStatus.NEW + d.leads.byStatus.CONTACTED + d.leads.byStatus.QUALIFIED;
  const closed = d.deals.wonCount + d.deals.lostCount;
  const avg = d.deals.openCount ? Math.round(d.deals.openValue / d.deals.openCount) : 0;
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 md:grid-cols-4">
      <Kpi title="Total leads" value={d.leads.total} sub={`${plural(open, "lead")} still open`} />
      <Kpi title="New leads in range" value={d.leads.newInRange} sub={`${showDay(range.from)} to ${showDay(range.to)}`} />
      <Kpi title="Open deals" value={d.deals.openCount} sub={`Avg ${formatMoney(avg)}`} />
      <Kpi title="Open pipeline value" value={formatMoney(d.deals.openValue)} sub={`Across ${plural(d.deals.openCount, "deal")}`} />
      <Kpi title="Won in range" value={formatMoney(d.deals.wonValue)} sub={`${plural(d.deals.wonCount, "deal")} closed`} />
      <Kpi title="Win rate" value={percent(d.deals.winRate)} sub={closed ? `${d.deals.wonCount} won, ${d.deals.lostCount} lost` : "No closed deals in range"} />
      <Kpi title="Pending tasks" value={d.tasks.pending} sub={`${d.tasks.dueToday} due today`} />
      <Kpi title="Overdue tasks" value={d.tasks.overdue} sub={d.tasks.overdue ? "Needs attention" : "All caught up"} warn={d.tasks.overdue > 0} />
    </div>
  );
}

// ---------- sales trends (hand-written SVG, GET /dashboard/trends) ----------
const monthName = (s: string, long: boolean) =>
  new Date(`${s}T00:00:00Z`).toLocaleDateString(undefined, { month: long ? "long" : "short", year: long ? "numeric" : undefined, timeZone: "UTC" });

/** x-axis label and tooltip heading for one bucket. */
function bucketLabels(p: DashboardTrends["points"][number], bucket: DashboardTrends["bucket"], multiYear: boolean): { label: string; title: string } {
  if (bucket === "day") return { label: showDay(p.start), title: showDay(p.start, true) };
  if (bucket === "week") return { label: showDay(p.start), title: p.start === p.end ? showDay(p.start, true) : `${showDay(p.start)} to ${showDay(p.end, true)}` };
  const fullMonth = p.start.endsWith("-01") && new Date(`${p.end}T00:00:00Z`).getUTCDate() === new Date(Date.UTC(+p.end.slice(0, 4), +p.end.slice(5, 7), 0)).getUTCDate();
  return {
    label: monthName(p.start, false) + (multiYear ? ` '${p.start.slice(2, 4)}` : ""),
    title: fullMonth ? monthName(p.start, true) : `${showDay(p.start)} to ${showDay(p.end, true)}`,
  };
}

function TrendPanels({ trends, loading, error, onRetry, wonValue, wonCount, newLeads }: {
  trends: DashboardTrends | null; loading: boolean; error: string | null; onRetry: () => void;
  wonValue: number; wonCount: number; newLeads: number;
}) {
  const multiYear = !!trends && trends.points.length > 0 && trends.points[0].start.slice(0, 4) !== trends.points.at(-1)!.start.slice(0, 4);
  const labelled = (pick: (p: DashboardTrends["points"][number]) => number): BarDatum[] =>
    (trends?.points ?? []).map((p) => ({ ...bucketLabels(p, trends!.bucket, multiYear), value: pick(p) }));
  const won = labelled((p) => p.wonValue);
  const leads = labelled((p) => p.newLeads);
  const wonEmpty = !!trends && !won.some((b) => b.value > 0);
  const leadsEmpty = !!trends && !leads.some((b) => b.value > 0);
  const failed = !trends && error;
  const first = !trends && !error;

  const body = (empty: boolean, emptyText: string, chart: () => React.ReactNode) =>
    failed ? (
      <div className="space-y-2"><Alert>{error}</Alert><Button variant="secondary" size="sm" onClick={onRetry} icon={faRotate}>Try again</Button></div>
    ) : first ? (
      <div role="status" aria-label="Loading chart"><Skeleton className="h-[208px] w-full" /></div>
    ) : empty ? (
      <div className="flex h-[208px] items-center justify-center text-slate-500">{emptyText}</div>
    ) : (
      <div className={`transition-opacity duration-150 motion-reduce:transition-none ${loading ? "opacity-50" : ""}`} aria-busy={loading}>{chart()}</div>
    );

  return (
    <div className="grid gap-3 *:h-full lg:grid-cols-2">
      <Card title="Won revenue" actions={<span className="tabular-nums">{formatMoney(wonValue)} from {plural(wonCount, "deal")}</span>}>
        {body(wonEmpty, "No won deals in this range", () => (
          <BarChart data={won} formatAxis={compactMoney} formatValue={formatMoney} seriesLabel="Won revenue" />
        ))}
      </Card>
      <Card title="New leads" actions={<span className="tabular-nums">{newLeads} in range</span>}>
        {body(leadsEmpty, "No new leads in this range", () => (
          <BarChart data={leads} formatAxis={compactCount} integer formatValue={(n) => plural(n, "lead")} seriesLabel="New leads" />
        ))}
      </Card>
    </div>
  );
}

// ---------- bar lists (pure CSS bars) ----------
const textLink = "text-xs font-medium text-indigo-600 hover:underline";

function Bar({ pct, color = "#818cf8", label }: { pct: number; color?: string; label: string }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-[3px] bg-slate-100" role="img" aria-label={label}>
      <div className="h-full rounded-[3px]" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

function PipelineByStage({ d }: { d: DashboardSummary }) {
  const max = Math.max(1, ...d.deals.byStage.map((s) => s.value));
  return (
    <Card title="Pipeline by stage" flush actions={<Link href="/deals" className={textLink}>Open deals</Link>}>
      {d.deals.openCount === 0 ? (
        <EmptyState title="No open deals" hint="Open deals are grouped by stage here." />
      ) : (
        <ul>
          {d.deals.byStage.map((s) => (
            <li key={s.stage} className="border-b border-slate-100 last:border-b-0">
              <Link href={`/deals?stage=${s.stage}`} className="grid grid-cols-[104px_24px_70px_1fr] items-center gap-2 px-3.5 py-2 hover:bg-slate-50">
                <span className="flex items-center gap-[7px] whitespace-nowrap"><Dot color={STAGE_COLOR[s.stage]} />{STAGE_LABEL[s.stage]}</span>
                <span className="text-right text-slate-500">{s.count}</span>
                <span className="text-right">{formatMoney(s.value)}</span>
                <Bar pct={Math.round((s.value / max) * 100)} label={`${formatMoney(s.value)} in ${STAGE_LABEL[s.stage]}`} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function LeadsByStatus({ d }: { d: DashboardSummary }) {
  const statuses = Object.keys(STATUS_LABEL) as LeadStatus[];
  const max = Math.max(1, ...statuses.map((s) => d.leads.byStatus[s]));
  return (
    <Card title="Leads by status" flush actions={<Link href="/leads" className={textLink}>Open leads</Link>}>
      {d.leads.total === 0 ? (
        <EmptyState title="No leads yet" hint="Leads you create show up here." />
      ) : (
        <ul>
          {statuses.map((s) => (
            <li key={s} className="border-b border-slate-100 last:border-b-0">
              <Link href={`/leads?status=${s}`} className="grid grid-cols-[104px_24px_1fr] items-center gap-2 px-3.5 py-2 hover:bg-slate-50">
                <span className="flex items-center gap-[7px] whitespace-nowrap"><Dot color={STATUS_COLOR[s]} />{STATUS_LABEL[s]}</span>
                <span className="text-right text-slate-500">{d.leads.byStatus[s]}</span>
                <Bar pct={Math.round((d.leads.byStatus[s] / max) * 100)} color={STATUS_COLOR[s]} label={`${d.leads.byStatus[s]} of ${d.leads.total}`} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ---------- tasks due ----------
function recordOf(t: Task): { href: string; name: string } | null {
  if (t.deal) return { href: `/deals/${t.deal.id}`, name: t.deal.title };
  if (t.lead) return { href: `/leads/${t.lead.id}`, name: t.lead.name };
  if (t.contact) return { href: `/contacts/${t.contact.id}`, name: t.contact.name };
  return null;
}

function TasksDue({ tasks, total, overdue, loading, onComplete }: { tasks: Task[]; total: number; overdue: number; loading: boolean; onComplete: (t: Task) => void }) {
  return (
    <Card
      title="Tasks due"
      flush
      actions={<><span>{overdue > 0 && `${overdue} overdue, `}{total} pending</span><Link href="/tasks" className={textLink}>All tasks</Link></>}
    >
      {loading ? (
        <div className="space-y-3 p-3.5" role="status" aria-label="Loading tasks">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-3" />)}</div>
      ) : tasks.length === 0 ? (
        <EmptyState title="No pending tasks" />
      ) : (
        <ul>
          {tasks.map((t) => {
            const rec = recordOf(t);
            return (
              <li key={t.id} className="flex items-center gap-2.5 border-b border-slate-100 px-3.5 py-[7px] last:border-b-0">
                <input type="checkbox" checked={false} className="size-[15px] shrink-0 accent-indigo-600" aria-label={`Complete: ${t.title}`} onChange={() => onComplete(t)} />
                <Link href={rec?.href ?? "/tasks"} title={t.title} className="min-w-0 flex-1 truncate hover:underline">
                  {t.title}{rec && <span className="text-slate-500"> - {rec.name}</span>}
                </Link>
                <span className={`whitespace-nowrap text-xs ${t.isOverdue ? "text-warn" : "text-slate-500"}`}>{formatDay(t.dueDate)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

// ---------- recent activity (GET /activities/recent, scoped like the records) ----------
function RecentActivityPanel({ compact = false }: { compact?: boolean }) {
  const feed = useApi<RecentActivity[]>("/activities/recent", { limit: compact ? 4 : 6 });
  const rows = feed.data ?? [];
  return (
    <Card title="Recent activity" flush className="h-full">
      {feed.loading && !feed.data ? (
        <div className="space-y-3 p-3.5" role="status" aria-label="Loading activity">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-3" />)}</div>
      ) : feed.error ? (
        <div className="p-3.5"><Alert>{feed.error}</Alert></div>
      ) : rows.length === 0 ? (
        <EmptyState title="No activity yet" hint="Notes, calls, emails and meetings you log show up here." />
      ) : (
        <ul>
          {rows.map((a) => {
            const rec = a.deal ? { href: `/deals/${a.deal.id}`, name: a.deal.title } : a.lead ? { href: `/leads/${a.lead.id}`, name: a.lead.name + (a.lead.companyName ? `, ${a.lead.companyName}` : "") } : null;
            return (
              <li key={a.id} className={`grid items-baseline gap-x-3 border-b border-slate-100 px-3.5 py-2 last:border-b-0 ${compact ? "grid-cols-[56px_1fr]" : "grid-cols-[64px_1fr_auto]"}`}>
                <span className="text-xs text-slate-500">{ACTIVITY_LABEL[a.type]}</span>
                <div className="min-w-0">
                  <p className="truncate text-slate-800" title={a.body}>{a.body}</p>
                  <p className="truncate text-xs text-slate-500">
                    {rec && <Link href={rec.href} className="hover:underline">{rec.name}</Link>}
                    {compact && <span>{rec ? ", " : ""}{formatRelative(a.createdAt)}</span>}
                  </p>
                </div>
                {!compact && <span className="whitespace-nowrap text-xs text-slate-500">{a.author?.name ? `${a.author.name.split(" ")[0]}, ` : ""}{formatRelative(a.createdAt)}</span>}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

// ---------- per-rep table (admin) ----------
function RepTable({ d }: { d: DashboardSummary }) {
  const num = "text-right";
  return (
    <Card title="Summary by rep" flush className="h-full" actions={<span>Won value is for the selected range</span>}>
      {d.reps.length === 0 ? (
        <EmptyState title="No sales reps yet" />
      ) : (
        <Table className="rounded-none border-0">
          <THead>
            <tr>
              <Th>Rep</Th>
              <Th className={num}>Leads</Th>
              <Th className={num}>Open deals</Th>
              <Th className={num}>Pipeline value</Th>
              <Th className={num}>Won in range</Th>
              <Th className={num}>Pending tasks</Th>
              <Th className={num}>Overdue tasks</Th>
            </tr>
          </THead>
          <TBody>
            {d.reps.map((r) => (
              <tr key={r.userId ?? "unassigned"}>
                <Td className="font-medium text-slate-900">
                  {r.name}
                  {!r.isActive && <span className="ml-2 text-xs font-normal text-slate-400">(inactive)</span>}
                </Td>
                <Td className={num}>{r.leads}</Td>
                <Td className={num}>{r.openDeals}</Td>
                <Td className={num}>{formatMoney(r.openValue)}</Td>
                <Td className={num}>{formatMoney(r.wonValue)}</Td>
                <Td className={num}>{r.pendingTasks}</Td>
                <Td className={`${num} ${r.overdueTasks > 0 ? "text-warn" : ""}`}>{r.overdueTasks}</Td>
              </tr>
            ))}
          </TBody>
        </Table>
      )}
    </Card>
  );
}

// ---------- loading skeleton ----------
function DashboardSkeleton() {
  return (
    <div className="space-y-3" role="status" aria-label="Loading dashboard">
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 md:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="space-y-2 bg-white px-3.5 py-3">
            <Skeleton className="h-2.5 w-1/2" />
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-2.5 w-3/4" />
          </div>
        ))}
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {[0, 1].map((i) => <Skeleton key={i} className="h-[290px] rounded-lg" />)}
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-60 rounded-lg" />)}
      </div>
    </div>
  );
}
