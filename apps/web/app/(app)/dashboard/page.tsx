"use client";
import Link from "next/link";
import { Suspense } from "react";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { useCurrentUser } from "@/components/AppShell";
import { Alert, Button, Card, Icon, EmptyState, Input, Select, Table, TBody, Td, Th, THead } from "@/components/ui";
import { formatMoney, STAGE_LABEL, STATUS_LABEL } from "@/lib/format";
import { useApi, useUrlState } from "@/lib/hooks";
import type { DashboardSummary, LeadStatus, UserOption } from "@/lib/types";
import { faBullseye, faFilter, faHandshake, faListCheck, faRotate, faTriangleExclamation, faTrophy, faUsers } from "@fortawesome/free-solid-svg-icons";

// useSearchParams needs a Suspense boundary in the App Router
export default function DashboardPage() {
  return (
    <Suspense fallback={<Skeleton />}>
      <Dashboard />
    </Suspense>
  );
}

// ---------- date range presets (UTC days, same as the API) ----------
const PRESETS = [
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "month", label: "This month" },
  { value: "90d", label: "Last 90 days" },
  { value: "custom", label: "Custom" },
];
const DAY = 86_400_000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const isValidDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/** from/to (YYYY-MM-DD) for a preset. "to" is always today; `inclusive` days back counts today. */
function presetRange(preset: string): { from: string; to: string } {
  const now = new Date();
  const to = isoDay(now);
  if (preset === "month") return { from: `${to.slice(0, 8)}01`, to };
  const days = preset === "7d" ? 7 : preset === "90d" ? 90 : 30;
  return { from: isoDay(new Date(now.getTime() - (days - 1) * DAY)), to };
}

/** "2025-06-01" -> "Jun 1, 2025" without time zone shifting. */
const showDay = (s: string) =>
  new Date(`${s}T00:00:00Z`).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });

const percent = (r: number | null) => (r === null ? "-" : `${Math.round(r * 100)}%`);

function Dashboard() {
  const me = useCurrentUser();
  const isAdmin = me.role === "ADMIN";
  const url = useUrlState();

  const preset = PRESETS.some((p) => p.value === url.get("preset")) ? url.get("preset") : "30d";
  const custom = { from: url.get("from"), to: url.get("to") };
  const range = preset === "custom" ? custom : presetRange(preset);
  // Do not call the API for half-typed / inverted custom ranges; show a hint instead
  const rangeError =
    preset !== "custom" ? null
    : !isValidDay(range.from) || !isValidDay(range.to) ? "Pick a start and an end date."
    : range.from > range.to ? "The start date must be on or before the end date."
    : null;
  const ownerId = isAdmin ? url.get("ownerId") : "";

  const summary = useApi<DashboardSummary>(rangeError ? null : "/dashboard/summary", { from: range.from, to: range.to, ownerId });
  const users = useApi<UserOption[]>(isAdmin ? "/users/options" : null);

  function pickPreset(value: string) {
    // Switching to Custom starts from the current range so the inputs are never empty
    if (value === "custom") url.set({ preset: value, from: range.from, to: range.to });
    else url.set({ preset: value === "30d" ? "" : value, from: "", to: "" });
  }

  const d = summary.data;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Dashboard</h1>
          <p className="text-sm text-slate-500">
            {isAdmin ? (ownerId ? "Showing one sales rep" : "Overall view of all sales reps") : "Your personal dashboard"}
            {!rangeError && <> &middot; range {showDay(range.from)} &ndash; {showDay(range.to)}</>}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-40"><Select aria-label="Date range" value={preset} onChange={(e) => pickPreset(e.target.value)} options={PRESETS} /></div>
          {preset === "custom" && (
            <>
              <div className="w-40"><Input aria-label="From date" type="date" value={custom.from} max={custom.to || undefined} onChange={(e) => url.set({ from: e.target.value })} /></div>
              <div className="w-40"><Input aria-label="To date" type="date" value={custom.to} min={custom.from || undefined} onChange={(e) => url.set({ to: e.target.value })} /></div>
            </>
          )}
          {isAdmin && (
            <div className="w-44">
              <Select
                aria-label="Sales rep"
                value={ownerId}
                onChange={(e) => url.set({ ownerId: e.target.value })}
                options={[{ value: "", label: "All reps" }, ...(users.data ?? []).filter((u) => u.role === "SALES_REP").map((u) => ({ value: u.id, label: u.name }))]}
              />
            </div>
          )}
        </div>
      </div>

      {rangeError && <Alert>{rangeError}</Alert>}
      {summary.error && (
        <div className="space-y-2">
          <Alert>{summary.error}</Alert>
          <Button variant="secondary" size="sm" onClick={summary.reload} icon={faRotate}>Try again</Button>
        </div>
      )}
      {summary.loading && !d && !rangeError && !summary.error && <Skeleton />}

      {d && (
        <div className={`space-y-6 ${summary.loading ? "opacity-60 transition-opacity" : ""}`}>
          <Kpis d={d} />
          <div className="grid gap-6 lg:grid-cols-2">
            <LeadsByStatus d={d} />
            <PipelineByStage d={d} />
          </div>
          <RepTable d={d} isAdmin={isAdmin} />
        </div>
      )}
    </div>
  );
}

// ---------- KPI cards ----------
function Kpi({ title, icon, value, sub, note, href, tone }: { title: string; icon: IconDefinition; value: string | number; sub?: string; note: string; href?: string; tone?: "red" }) {
  const body = (
    <div className={`h-full rounded-lg border bg-white p-4 shadow-sm ${tone === "red" ? "border-red-200" : "border-slate-200"} ${href ? "transition-colors hover:border-indigo-300" : ""}`}>
      <p className="flex items-center justify-between text-sm font-medium text-slate-600">
        {title}
        <span className={`flex h-8 w-8 items-center justify-center rounded-md text-base ${tone === "red" ? "bg-red-50 text-red-600" : "bg-indigo-50 text-indigo-600"}`}>
          <Icon icon={icon} />
        </span>
      </p>
      <p className={`mt-1 text-2xl font-semibold ${tone === "red" ? "text-red-600" : "text-slate-900"}`}>{value}</p>
      {sub && <p className="mt-0.5 text-sm text-slate-600">{sub}</p>}
      <p className="mt-2 text-xs uppercase tracking-wide text-slate-400">{note}</p>
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

function Kpis({ d }: { d: DashboardSummary }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
      <Kpi title="Total leads" icon={faBullseye} value={d.leads.total} sub={`${d.leads.newInRange} new in range`} note="Current" href="/leads" />
      <Kpi title="Open deals" icon={faHandshake} value={d.deals.openCount} sub={`${formatMoney(d.deals.openValue)} pipeline`} note="Current" href="/deals" />
      <Kpi
        title="Won value"
        icon={faTrophy}
        value={formatMoney(d.deals.wonValue)}
        sub={`${d.deals.wonCount} won, ${d.deals.lostCount} lost - win rate ${percent(d.deals.winRate)}`}
        note="In selected range"
      />
      <Kpi title="Pending tasks" icon={faListCheck} value={d.tasks.pending} sub={`${d.tasks.dueToday} due today`} note="Current" href="/tasks" />
      <Kpi title="Overdue tasks" icon={faTriangleExclamation} value={d.tasks.overdue} sub={`${d.tasks.completedInRange} completed in range`} note="Current" href="/tasks?view=overdue" tone={d.tasks.overdue > 0 ? "red" : undefined} />
    </div>
  );
}

// ---------- bar lists (pure CSS bars) ----------
function BarRow({ label, href, count, detail, max }: { label: string; href: string; count: number; detail?: string; max: number }) {
  const pct = max > 0 ? Math.round((count / max) * 100) : 0;
  return (
    <li>
      <Link href={href} className="group block rounded-md px-2 py-1.5 hover:bg-slate-50">
        <div className="flex items-baseline justify-between text-sm">
          <span className="font-medium text-slate-700 group-hover:text-indigo-600">{label}</span>
          <span className="text-slate-600">{count}{detail && <span className="ml-2 text-slate-400">{detail}</span>}</span>
        </div>
        <div className="mt-1 h-2 rounded-full bg-slate-100">
          <div className="h-2 rounded-full bg-indigo-500" style={{ width: `${pct}%` }} role="presentation" />
        </div>
      </Link>
    </li>
  );
}

function LeadsByStatus({ d }: { d: DashboardSummary }) {
  const statuses = Object.keys(STATUS_LABEL) as LeadStatus[];
  const max = Math.max(...statuses.map((s) => d.leads.byStatus[s]));
  return (
    <Card title="Leads by status (current)" icon={faBullseye}>
      {d.leads.total === 0 ? (
        <EmptyState icon={faBullseye} title="No leads yet" hint="Leads you create will show up here." />
      ) : (
        <ul className="space-y-1">
          {statuses.map((s) => (
            <BarRow key={s} label={STATUS_LABEL[s]} count={d.leads.byStatus[s]} max={max} href={`/leads?status=${s}`} />
          ))}
        </ul>
      )}
    </Card>
  );
}

function PipelineByStage({ d }: { d: DashboardSummary }) {
  const max = Math.max(...d.deals.byStage.map((s) => s.count));
  return (
    <Card title="Open pipeline by stage (current)" icon={faFilter}>
      {d.deals.openCount === 0 ? (
        <EmptyState icon={faHandshake} title="No open deals" hint="Open deals will be grouped by stage here." />
      ) : (
        <ul className="space-y-1">
          {d.deals.byStage.map((s) => (
            <BarRow key={s.stage} label={STAGE_LABEL[s.stage]} count={s.count} detail={formatMoney(s.value)} max={max} href={`/deals?stage=${s.stage}`} />
          ))}
        </ul>
      )}
    </Card>
  );
}

// ---------- per-rep table ----------
function RepTable({ d, isAdmin }: { d: DashboardSummary; isAdmin: boolean }) {
  const title = isAdmin && d.scope === "all" ? "Sales rep summary" : "My summary";
  return (
    <Card title={title} icon={faUsers}>
      {d.reps.length === 0 ? (
        <EmptyState icon={faUsers} title="No sales reps yet" />
      ) : (
        <Table>
          <THead>
            <tr>
              <Th>{isAdmin ? "Rep" : "Name"}</Th>
              <Th>Leads</Th>
              <Th>Open deals</Th>
              <Th>Pipeline value</Th>
              <Th>Won value (range)</Th>
              <Th>Pending tasks</Th>
              <Th>Overdue tasks</Th>
            </tr>
          </THead>
          <TBody>
            {d.reps.map((r) => (
              <tr key={r.userId ?? "unassigned"}>
                <Td>
                  <span className="font-medium text-slate-900">{r.name}</span>
                  {!r.isActive && <span className="ml-2 text-xs text-slate-400">(inactive)</span>}
                </Td>
                <Td>{r.leads}</Td>
                <Td>{r.openDeals}</Td>
                <Td>{formatMoney(r.openValue)}</Td>
                <Td>{formatMoney(r.wonValue)}</Td>
                <Td>{r.pendingTasks}</Td>
                <Td><span className={r.overdueTasks > 0 ? "font-medium text-red-600" : ""}>{r.overdueTasks}</span></Td>
              </tr>
            ))}
          </TBody>
        </Table>
      )}
    </Card>
  );
}

// ---------- loading skeleton ----------
function Skeleton() {
  const block = "animate-pulse rounded-lg bg-slate-200";
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => <div key={i} className={`${block} h-28`} />)}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className={`${block} h-64`} />
        <div className={`${block} h-64`} />
      </div>
      <div className={`${block} h-40`} />
    </div>
  );
}
