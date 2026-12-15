"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import type { AutomationRule } from "@/lib/types";
import { useCurrentUser } from "@/components/AppShell";
import { Page } from "@/components/Page";
import { PageHeader } from "@/components/PageHeader";
import { Alert, Button, Card, Skeleton, Switch, useToast } from "@/components/ui";
import { errText } from "@/lib/errors";
import { useApi } from "@/lib/hooks";
import { formatRelative, plural } from "@/lib/format";

const MIN_DAYS = 1;
const MAX_DAYS = 30;
const DAYS_ERROR = `Enter a whole number from ${MIN_DAYS} to ${MAX_DAYS}`;

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** "When a deal moves to Won, create a kick-off task for the deal and mark its lead Converted." */
const sentence = (r: Pick<AutomationRule, "trigger" | "action">) => `When ${lowerFirst(r.trigger)}, ${lowerFirst(r.action)}.`;

/** "Ran 12 times, last 2 days ago" / "Not run yet". */
function runLine(r: Pick<AutomationRule, "runCount" | "lastRunAt">) {
  if (r.runCount === 0 || !r.lastRunAt) return "Not run yet";
  return `Ran ${plural(r.runCount, "time")}, last ${formatRelative(r.lastRunAt)}`;
}

export default function AutomationsPage() {
  const me = useCurrentUser();
  const toast = useToast();
  const { data, error, reload } = useApi<AutomationRule[]>(me.role === "ADMIN" ? "/automation/rules" : null);
  // Edits (optimistic, then the server's answer) are laid over the loaded list
  const [edits, setEdits] = useState<Record<string, Partial<AutomationRule>>>({});
  const rules = data?.map((r) => ({ ...r, ...edits[r.key] })) ?? null;

  if (me.role !== "ADMIN") {
    return <Page><PageHeader title="Automations" /><p className="text-slate-600">Only administrators can manage automations.</p></Page>;
  }

  /** Applies a patch to one rule in the list (used for optimistic updates and the server's answer). */
  const replace = (key: string, patch: Partial<AutomationRule>) => setEdits((e) => ({ ...e, [key]: { ...e[key], ...patch } }));

  async function save(rule: AutomationRule, body: { enabled?: boolean; dueInDays?: number }) {
    const previous = { enabled: rule.enabled, dueInDays: rule.dueInDays };
    replace(rule.key, body); // optimistic
    try {
      const saved = await api<AutomationRule>(`/automation/rules/${rule.key}`, { method: "PATCH", body });
      replace(rule.key, saved);
      toast(
        body.enabled !== undefined
          ? `${rule.name} ${saved.enabled ? "turned on" : "turned off"}`
          : `${rule.name}: due in ${plural(saved.dueInDays, "day")}`,
      );
    } catch (e) {
      replace(rule.key, previous); // roll back
      toast(`Could not save ${rule.name}: ${errText(e)}`);
    }
  }

  return (
    <Page>
      <PageHeader title="Automations" />
      <p className="mb-3 max-w-2xl text-sm text-slate-500">
        Changes apply to new events only. Turning a rule on does not create tasks for leads or deals that changed earlier.
      </p>
      {error && (
        <div className="mb-3 flex max-w-3xl items-start gap-3">
          <div className="flex-1"><Alert>{error}</Alert></div>
          <Button variant="secondary" onClick={reload}>Retry</Button>
        </div>
      )}
      {(rules || !error) && <Card flush className="max-w-3xl">
        {!rules && !error && <RuleSkeleton />}
        {rules && (
          <ul>
            {rules.map((r) => <RuleRow key={r.key} rule={r} onSave={(body) => save(r, body)} />)}
          </ul>
        )}
      </Card>}
    </Page>
  );
}

function RuleRow({ rule, onSave }: { rule: AutomationRule; onSave: (body: { enabled?: boolean; dueInDays?: number }) => Promise<void> }) {
  // null = show the saved value; a string = what the user is typing (kept while it is invalid)
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const draft = typed ?? String(rule.dueInDays);

  async function commit() {
    const text = draft.trim();
    const n = Number(text);
    if (!/^\d+$/.test(text) || n < MIN_DAYS || n > MAX_DAYS) {
      setError(DAYS_ERROR);
      return;
    }
    setError(null);
    setTyped(null);
    if (n !== rule.dueInDays) await onSave({ dueInDays: n }); // a failed save rolls the value back by itself
  }

  const base = `rule-${rule.key}`;
  return (
    <li className="flex items-start gap-4 border-b border-slate-100 px-3.5 py-3 last:border-b-0">
      <div className="min-w-0 flex-1">
        <h3 id={base} className={`text-sm font-medium ${rule.enabled ? "text-slate-900" : "text-slate-500"}`}>{rule.name}</h3>
        <p className="mt-0.5 text-sm text-slate-600">{sentence(rule)}</p>
        <p className="mt-1 text-xs tabular-nums text-slate-400">{runLine(rule)}</p>
      </div>
      <div className="flex w-[250px] shrink-0 items-start justify-end gap-4">
        <div className="flex flex-col items-end gap-1">
          <label className="flex items-center gap-2 text-xs text-slate-500">
            Due in
            <input
              type="number"
              inputMode="numeric"
              min={MIN_DAYS}
              max={MAX_DAYS}
              step={1}
              value={draft}
              aria-label={`${rule.name}: days until the task is due`}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${base}-err` : undefined}
              onChange={(e) => { setTyped(e.target.value); if (error) setError(null); }}
              onBlur={() => { if (typed !== null) void commit(); }}
              onKeyDown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); if (typed !== null) void commit(); }
                if (e.key === "Escape") { setTyped(null); setError(null); }
              }}
              className="h-[30px] w-16 rounded-md border border-slate-200 bg-white px-[9px] text-right text-sm tabular-nums text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100 aria-[invalid=true]:border-amber-500"
            />
            <span className="w-7">{Number(draft) === 1 ? "day" : "days"}</span>
          </label>
          {error && <span id={`${base}-err`} className="text-xs text-warn">{error}</span>}
        </div>
        <div className="flex h-[30px] items-center">
          <Switch checked={rule.enabled} label={rule.name} onChange={(enabled) => void onSave({ enabled })} />
        </div>
      </div>
    </li>
  );
}

function RuleSkeleton() {
  return (
    <div role="status" aria-label="Loading automations">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="flex items-start gap-4 border-b border-slate-100 px-3.5 py-3 last:border-b-0">
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3 w-40" />
            <Skeleton className="h-2.5 w-2/3" />
            <Skeleton className="h-2 w-28" />
          </div>
          <Skeleton className="h-[30px] w-32" />
          <Skeleton className="h-[18px] w-8 rounded-full" />
        </div>
      ))}
    </div>
  );
}
