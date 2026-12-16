"use client";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AiAssistantCard } from "@/components/crm/AiAssistantCard";
import { PriorityBadge } from "@/components/crm/badges";
import { ActivityFeed } from "@/components/crm/ActivityFeed";
import { DealsCard } from "@/components/crm/DealsCard";
import { Fact, Facts } from "@/components/crm/DetailBits";
import { LeadForm } from "@/components/crm/LeadForm";
import { TasksCard } from "@/components/crm/TasksCard";
import { Alert, Badge, Button, ConfirmDialog, Dot, Icon, Menu, Modal, Skeleton, Tabs, Kbd, useToast, type MenuItem } from "@/components/ui";
import { api } from "@/lib/api";
import { errText } from "@/lib/errors";
import { BAND_COLOR, BAND_LABEL, formatFollowUp, formatMoney, formatRelative, initials, SOURCE_LABEL, STATUS_COLOR, STATUS_LABEL } from "@/lib/format";
import { useRememberRecent } from "@/lib/recent";
import { notifyTasksChanged, useApi } from "@/lib/hooks";
import { notifyLeadsChanged } from "@/lib/leads";
import type { LeadDetail, LeadStatus } from "@/lib/types";
import { faChevronDown, faEnvelope, faPhone, faPlus } from "@fortawesome/free-solid-svg-icons";

export default function LeadDetailPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <Suspense fallback={null}>
      <LeadDetailView key={id} id={id} />
    </Suspense>
  );
}

type Tab = "activity" | "tasks" | "deals";
const LIST_PARAMS = ["search", "status", "source", "priority", "followUp", "ownerId", "archived", "sortBy", "sortOrder", "page"];

function LeadDetailView({ id }: { id: string }) {
  const toast = useToast();
  const sp = useSearchParams();
  const lead = useApi<LeadDetail>(`/leads/${id}`);
  useRememberRecent(lead.data ? { kind: "lead", id, label: lead.data.name, sub: lead.data.company?.name ?? lead.data.companyName ?? undefined } : null);
  const [tab, setTab] = useState<Tab>("activity");
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [addTask, setAddTask] = useState(false);
  const [addDeal, setAddDeal] = useState(false);

  // Number keys switch tabs (not while typing or while a dialog is open)
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement;
      if (t.matches("input, textarea, select") || t.isContentEditable || t.closest('[role="dialog"], [role="menu"]')) return;
      const next = ({ "1": "activity", "2": "tasks", "3": "deals" } as const)[e.key as "1" | "2" | "3"];
      if (next) setTab(next);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Back to the list keeps its filters, search and page
  const listQs = (() => {
    const next = new URLSearchParams();
    LIST_PARAMS.forEach((k) => { const v = sp.get(k); if (v) next.set(k, v); });
    const qs = next.toString();
    return qs ? `?${qs}` : "";
  })();

  const changed = () => { lead.reload(); notifyLeadsChanged(); };

  if (lead.loading && !lead.data) {
    return (
      <div className="space-y-3 p-5" role="status" aria-label="Loading lead">
        <Skeleton className="h-3 w-24" />
        <div className="flex items-center gap-3"><Skeleton className="size-10 rounded-full" /><Skeleton className="h-5 w-48" /></div>
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (lead.error || !lead.data) {
    return (
      <div className="space-y-3 p-5">
        <Alert>{lead.status === 404 ? "This lead does not exist or you do not have access to it." : lead.error}</Alert>
        <Link href={`/leads${listQs}`} className="text-indigo-600 hover:underline">Leads</Link>
      </div>
    );
  }
  const l = lead.data;
  const archived = !!l.archivedAt;
  const openDealValue = l.deals.filter((d) => d.stage !== "WON" && d.stage !== "LOST").reduce((s, d) => s + d.value, 0);
  const pendingTasks = l.tasks.filter((t) => t.status === "PENDING").length;

  async function setStatus(status: LeadStatus) {
    if (status === l.status) return;
    try {
      await api(`/leads/${id}`, { method: "PATCH", body: { status } });
      toast(`Status set to ${STATUS_LABEL[status]}`);
      notifyTasksChanged(); // qualifying a lead can create a follow-up task
      changed();
    } catch (e) {
      toast(errText(e), { duration: 7000 });
    }
  }

  async function archive(restore: boolean) {
    setBusy(true);
    try {
      await api(`/leads/${id}/${restore ? "restore" : "archive"}`, { method: "POST" });
      setConfirming(false);
      toast(restore ? "Lead restored" : "Lead archived", restore ? undefined : { action: { label: "Undo", onClick: () => void archive(true) } });
      changed();
    } catch (e) {
      setConfirming(false);
      toast(errText(e), { duration: 7000 });
    } finally {
      setBusy(false);
    }
  }

  const statusItems: MenuItem[] = (Object.keys(STATUS_LABEL) as LeadStatus[]).map((k) => ({
    label: <><Dot color={STATUS_COLOR[k]} />{STATUS_LABEL[k]}</>,
    checked: l.status === k,
    onSelect: () => void setStatus(k),
  }));

  const company = l.company ? <Link href={`/companies/${l.company.id}`} className="text-slate-700 hover:text-indigo-600 hover:underline">{l.company.name}</Link> : l.companyName;

  return (
    <div className="h-full overflow-auto min-[1100px]:grid min-[1100px]:grid-cols-[minmax(0,1fr)_290px] min-[1100px]:overflow-hidden">
      <div id="lead-detail" tabIndex={-1} aria-label="Lead detail" className="min-w-0 px-5 pb-16 pt-4 outline-none min-[1100px]:overflow-auto">
        <nav aria-label="Breadcrumb" className="mb-3 text-xs text-slate-500">
          <Link href={`/leads${listQs}`} className="hover:text-slate-900 hover:underline">Leads</Link>
          <span className="mx-1.5 text-slate-300" aria-hidden>/</span>
          <span className="text-slate-900" aria-current="page">{l.name}</span>
        </nav>

        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-slate-100 text-sm font-semibold text-slate-700" aria-hidden>{initials(l.name)}</span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-xl font-semibold leading-tight text-slate-900">{l.name}</h1>
            <p className="mt-0.5 flex items-center gap-2 text-slate-500">
              <span className="truncate">{company}</span>
              {archived && <Badge>Archived</Badge>}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {archived ? (
              <span className="inline-flex h-7 items-center gap-[7px] rounded-md border border-slate-200 bg-slate-50 px-[9px] font-medium text-slate-700">
                <Dot color={STATUS_COLOR[l.status]} />{STATUS_LABEL[l.status]}
              </span>
            ) : (
              <Menu
                side="bottom"
                align="right"
                items={statusItems}
                trigger={
                  <button type="button" aria-label={`Status: ${STATUS_LABEL[l.status]}. Change`} className="press inline-flex h-7 items-center gap-[7px] rounded-md border border-slate-200 bg-white px-[9px] font-medium hover:bg-slate-100">
                    <Dot color={STATUS_COLOR[l.status]} />{STATUS_LABEL[l.status]}<Icon icon={faChevronDown} className="text-[10px] text-slate-500" />
                  </button>
                }
              />
            )}
            {!archived && <Button variant="secondary" onClick={() => setEditing(true)}>Edit</Button>}
            {archived
              ? <Button variant="secondary" disabled={busy} onClick={() => void archive(true)}>Restore</Button>
              : <Button variant="secondary" onClick={() => setConfirming(true)}>Archive</Button>}
          </div>
        </div>

        {archived && <div className="mt-3"><Alert tone="info">This lead is archived. Restore it to make changes.</Alert></div>}

        <Facts cols={4}>
          <Fact label="Owner">{l.owner?.name ?? "Unassigned"}</Fact>
          <Fact label="Open deal value">{openDealValue > 0 ? formatMoney(openDealValue) : undefined}</Fact>
          <Fact label="Source">{SOURCE_LABEL[l.source]}</Fact>
          <Fact label="Priority"><PriorityBadge priority={l.priority} /></Fact>
          <Fact label="Next follow-up" wide warn={l.nextFollowUp?.isOverdue}>
            {l.nextFollowUp && (
              <span className="flex min-w-0 flex-col">
                <button type="button" onClick={() => setTab("tasks")} className="line-clamp-2 text-left hover:underline focus-visible:underline" title={l.nextFollowUp.title}>{l.nextFollowUp.title}</button>
                <span className="text-xs font-normal">{formatFollowUp(l.nextFollowUp.dueDate, l.nextFollowUp.isOverdue)}</span>
              </span>
            )}
          </Fact>
          <Fact label="Updated">{formatRelative(l.updatedAt)}</Fact>
          <Fact label="Created">{formatRelative(l.createdAt)}</Fact>
        </Facts>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pb-2.5 text-slate-700">
          {l.email && <a href={`mailto:${l.email}`} className="inline-flex items-center gap-1.5 hover:text-indigo-600"><Icon icon={faEnvelope} className="text-slate-400" />{l.email}</a>}
          {l.phone && <a href={`tel:${l.phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1.5 hover:text-indigo-600"><Icon icon={faPhone} className="text-slate-400" />{l.phone}</a>}
          {l.contact && (
            <span className="text-slate-500">Contact: <Link href={`/contacts/${l.contact.id}`} className="text-indigo-600 hover:underline">{l.contact.firstName} {l.contact.lastName}</Link></span>
          )}
          {!l.email && !l.phone && !l.contact && <span className="text-slate-400">No contact details yet.</span>}
        </div>
        <div className="max-w-[65ch] pb-3 text-slate-700">
          <div className="mb-0.5 text-[11.5px] text-slate-500">Notes</div>
          {l.notes ? <p className="whitespace-pre-wrap">{l.notes}</p> : <span className="text-slate-400">No notes yet. Add some with Edit.</span>}
        </div>

        <Tabs<Tab>
          aria-label="Lead sections"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: "activity", label: "Activity", count: l.activities.length },
            { value: "tasks", label: "Tasks", count: pendingTasks },
            { value: "deals", label: "Deals", count: l.deals.length },
          ]}
          actions={
            tab === "tasks" ? (!archived && <Button size="sm" variant="secondary" icon={faPlus} onClick={() => setAddTask(true)}>Add task</Button>)
            : tab === "deals" ? (!archived && <Button size="sm" variant="secondary" icon={faPlus} onClick={() => setAddDeal(true)}>New deal</Button>)
            : <span className="flex items-center gap-1 text-[11.5px] text-slate-400"><Kbd>1</Kbd><Kbd>2</Kbd><Kbd>3</Kbd> switch tab</span>
          }
        />
        <div role="tabpanel">
          {tab === "activity" && <ActivityFeed bare activities={l.activities} statusChanges={l.statusHistory} parent={{ leadId: l.id }} onAdded={changed} readOnly={archived} />}
          {tab === "tasks" && <div className="mt-2"><TasksCard bare tasks={l.tasks} link={{ leadId: l.id }} onChanged={changed} addOpen={addTask} onAddOpenChange={setAddTask} canAdd={!archived} /></div>}
          {tab === "deals" && <div className="mt-2"><DealsCard bare deals={l.deals} leadId={l.id} canCreate={!archived} onChanged={changed} addOpen={addDeal} onAddOpenChange={setAddDeal} /></div>}
        </div>
      </div>

      <aside aria-label="Score and AI assistant" className="border-t border-slate-200 bg-app px-3.5 pb-16 pt-4 min-[1100px]:overflow-auto min-[1100px]:border-l min-[1100px]:border-t-0">
        <section aria-labelledby="lead-score-h" className="mb-4">
          <div className="flex items-baseline justify-between">
            <h2 id="lead-score-h" className="font-semibold text-slate-900">Lead score</h2>
            <span className="inline-flex items-center gap-1.5 tabular-nums"><Dot color={BAND_COLOR[l.score.band]} /><span className="text-slate-500">{BAND_LABEL[l.score.band]}</span><span className="text-base font-semibold text-slate-900">{l.score.score}</span></span>
          </div>
          <ul className="mt-2 divide-y divide-slate-100 rounded-md border border-slate-200 bg-white">
            {l.score.factors.map((f) => (
              <li key={f.label} className="flex items-baseline justify-between gap-3 px-2.5 py-1.5">
                <span className="min-w-0 text-slate-700">{f.label}</span>
                <span className={`shrink-0 tabular-nums font-medium ${f.points > 0 ? "text-emerald-700" : f.points < 0 ? "text-rose-700" : "text-slate-500"}`}>{f.points > 0 ? `+${f.points}` : f.points < 0 ? `\u2212${-f.points}` : "0"}</span>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-xs text-slate-500">Calculated from this lead&apos;s status, priority, source, activity, deals and tasks.</p>
        </section>
        <AiAssistantCard leadId={l.id} archived={archived} onActivitySaved={changed} />
      </aside>

      <Modal open={editing} title="Edit lead" widthClass="max-w-2xl" onClose={() => setEditing(false)}>
        <LeadForm
          lead={l}
          onCancel={() => setEditing(false)}
          onSaved={() => { setEditing(false); toast("Lead updated"); notifyTasksChanged(); changed(); }}
        />
      </Modal>
      <ConfirmDialog
        open={confirming}
        title="Archive this lead?"
        message={`${l.name} will be hidden from the leads list. You can bring it back with Show archived in Filters.`}
        confirmLabel="Archive"
        busy={busy}
        onConfirm={() => void archive(false)}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
