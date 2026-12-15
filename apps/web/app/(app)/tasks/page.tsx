"use client";
import Link from "next/link";
import { Suspense, useState } from "react";
import { useCurrentUser } from "@/components/AppShell";
import { ExportCsvButton } from "@/components/crm/ExportCsvButton";
import { AUTOMATION_HINT } from "@/components/crm/TasksCard";
import { TaskFormModal } from "@/components/crm/TaskFormModal";
import { PageHeader } from "@/components/PageHeader";
import { Page } from "@/components/Page";
import { Alert, Badge, Button, EmptyState, Icon, Menu, Pagination, Select, SkeletonRows, Table, TBody, Td, Th, THead, Tabs, Tooltip, useToast, type MenuItem } from "@/components/ui";
import { api } from "@/lib/api";
import { errText } from "@/lib/errors";
import { formatDay, formatDateTime, formatOverdue, TASK_STATUS_LABEL, TASK_STATUS_TONE } from "@/lib/format";
import { notifyTasksChanged, useApi, useOnNewParam, useUrlState } from "@/lib/hooks";
import type { Paginated, Task, TaskStatus, UserOption } from "@/lib/types";
import { faChevronDown, faEllipsis, faListCheck, faPlus } from "@fortawesome/free-solid-svg-icons";

// useSearchParams needs a Suspense boundary in the App Router
export default function TasksPage() {
  return (
    <Suspense fallback={null}>
      <TasksList />
    </Suspense>
  );
}

type View = "upcoming" | "overdue" | "all" | "completed";
const VIEWS: View[] = ["upcoming", "overdue", "all", "completed"];
const PAGE_SIZE = 15;

/** Query for one tab: the API knows upcoming / overdue / all; "Completed" is All filtered by status. */
const viewQuery = (view: View) => (view === "completed" ? { view: "all", status: "COMPLETED" } : { view });

/** The record a task is about, as a link. */
function LinkedRecord({ task }: { task: Task }) {
  const cls = "text-indigo-600 hover:underline";
  const row = (kind: string, href: string, name: string) => (
    <span className="flex min-w-0 gap-1"><span className="shrink-0 text-slate-400">{kind}</span><Link className={`truncate ${cls}`} href={href}>{name}</Link></span>
  );
  if (task.deal) return row("Deal", `/deals/${task.deal.id}`, task.deal.title);
  if (task.lead) return row("Lead", `/leads/${task.lead.id}`, task.lead.name);
  if (task.contact) return row("Contact", `/contacts/${task.contact.id}`, task.contact.name);
  return <span className="text-slate-400">-</span>;
}

function TasksList() {
  const me = useCurrentUser();
  const isAdmin = me.role === "ADMIN";
  const toast = useToast();
  const url = useUrlState();
  const [creating, setCreating] = useState(false);
  useOnNewParam(() => setCreating(true));
  const [editing, setEditing] = useState<Task | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const rawView = url.get("view") as View;
  const view: View = VIEWS.includes(rawView) ? rawView : "upcoming";
  const page = Number(url.get("page")) || 1;
  const sortOrder = url.get("sortOrder") === "desc" ? "desc" : "asc";
  const assigneeId = isAdmin ? url.get("assigneeId") : "";

  const tasks = useApi<Paginated<Task>>("/tasks", { ...viewQuery(view), assigneeId, sortBy: "dueDate", sortOrder, page, pageSize: PAGE_SIZE });
  const users = useApi<UserOption[]>(isAdmin ? "/users/options" : null);

  // Counts for the tab labels: one tiny request per tab, with the same assignee filter
  const cUpcoming = useApi<Paginated<Task>>("/tasks", { ...viewQuery("upcoming"), assigneeId, pageSize: 1 });
  const cOverdue = useApi<Paginated<Task>>("/tasks", { ...viewQuery("overdue"), assigneeId, pageSize: 1 });
  const cAll = useApi<Paginated<Task>>("/tasks", { ...viewQuery("all"), assigneeId, pageSize: 1 });
  const cDone = useApi<Paginated<Task>>("/tasks", { ...viewQuery("completed"), assigneeId, pageSize: 1 });
  const counts: Record<View, number | undefined> = {
    upcoming: cUpcoming.data?.meta.total, overdue: cOverdue.data?.meta.total, all: cAll.data?.meta.total, completed: cDone.data?.meta.total,
  };
  const reloadAll = () => { tasks.reload(); cUpcoming.reload(); cOverdue.reload(); cAll.reload(); cDone.reload(); notifyTasksChanged(); };

  // Skeleton on the first load and when the tab / filter / page changes; reloads after an action keep the rows
  const [settledKey, setSettledKey] = useState<string | null>(null);
  if (!tasks.loading && settledKey !== url.key) setSettledKey(url.key); // remember the last view that finished loading
  const showSkeleton = tasks.loading && settledKey !== url.key;

  async function setStatus(task: Task, status: TaskStatus, undo = true) {
    setBusyId(task.id);
    try {
      await api(`/tasks/${task.id}`, { method: "PATCH", body: { status } });
      const msg = status === "COMPLETED" ? "Task completed" : status === "CANCELLED" ? "Task cancelled" : "Task reopened";
      toast(msg, undo && status !== "PENDING" ? { action: { label: "Undo", onClick: () => void setStatus(task, "PENDING", false) } } : undefined);
      reloadAll();
    } catch (e) {
      toast(errText(e), { duration: 7000 });
    } finally {
      setBusyId(null);
    }
  }

  const exportQuery = { ...viewQuery(view), assigneeId, sortBy: "dueDate", sortOrder };
  const rows = tasks.data?.data ?? [];
  const meta = tasks.data?.meta;

  const menuItems = (t: Task): MenuItem[] => [
    ...(t.status === "PENDING"
      ? [{ label: "Complete", onSelect: () => void setStatus(t, "COMPLETED") }, { label: "Cancel task", onSelect: () => void setStatus(t, "CANCELLED") }]
      : [{ label: "Reopen", onSelect: () => void setStatus(t, "PENDING") }]),
    { label: "Edit", onSelect: () => setEditing(t) },
  ];

  const emptyCopy: Record<View, [string, string]> = {
    upcoming: ["No upcoming tasks", "Create a task to keep track of your next steps."],
    overdue: ["Nothing overdue", "You are all caught up."],
    all: ["No tasks yet", "Create a task to keep track of your next steps."],
    completed: ["No completed tasks", "Tasks you complete will show up here."],
  };

  return (
    <Page>
      <PageHeader title="Tasks" actions={<>
        <ExportCsvButton path="/tasks/export" query={exportQuery} />
        <Button icon={faPlus} onClick={() => setCreating(true)}>New task</Button>
      </>} />

      <Tabs<View>
        aria-label="Task views"
        className="mb-3"
        value={view}
        onChange={(v) => url.set({ view: v === "upcoming" ? "" : v, page: "" })}
        tabs={VIEWS.map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1), count: counts[v] }))}
        actions={isAdmin && (
          <div className="w-44">
            <Select aria-label="Assignee" value={url.get("assigneeId")} onChange={(e) => url.set({ assigneeId: e.target.value, page: "" })}
              options={[{ value: "", label: "All assignees" }, ...(users.data ?? []).map((u) => ({ value: u.id, label: u.name }))]} />
          </div>
        )}
      />

      {tasks.error && <Alert>{tasks.error}</Alert>}
      {showSkeleton && !tasks.error && <div className="overflow-hidden rounded-lg border border-slate-200 bg-white"><SkeletonRows rows={8} label="Loading tasks" /></div>}

      {!showSkeleton && tasks.data && rows.length === 0 && (
        <div className="rounded-lg border border-slate-200 bg-white">
          <EmptyState
            icon={faListCheck}
            title={emptyCopy[view][0]}
            hint={emptyCopy[view][1]}
            action={view !== "overdue" && <Button icon={faPlus} onClick={() => setCreating(true)}>New task</Button>}
          />
        </div>
      )}

      {!showSkeleton && rows.length > 0 && (
        <div className={tasks.loading ? "opacity-60" : ""}>
          <Table>
            <THead>
              <tr>
                <Th className="w-9"><span className="sr-only">Done</span></Th>
                <Th className="w-[34%] text-left">Task</Th>
                <Th className="text-left">Linked to</Th>
                <Th className="text-left">Assignee</Th>
                <Th className="text-left" aria-sort={sortOrder === "asc" ? "ascending" : "descending"}>
                  <button type="button" className="inline-flex items-center gap-1 font-medium hover:text-slate-900" onClick={() => url.set({ sortOrder: sortOrder === "asc" ? "desc" : "asc", page: "" })}>
                    Due <Icon icon={faChevronDown} className={`text-[9px] ${sortOrder === "asc" ? "rotate-180" : ""}`} />
                  </button>
                </Th>
                <Th className="text-left">Status</Th>
                <Th className="w-10"><span className="sr-only">Actions</span></Th>
              </tr>
            </THead>
            <TBody>
              {rows.map((t) => {
                const done = t.status === "COMPLETED";
                const cancelled = t.status === "CANCELLED";
                return (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <Td className="w-9 pr-0">
                      <input
                        type="checkbox"
                        className="size-[15px] accent-indigo-600"
                        checked={done}
                        disabled={cancelled || busyId === t.id}
                        aria-label={`${done ? "Reopen" : "Complete"}: ${t.title}`}
                        onChange={() => void setStatus(t, done ? "PENDING" : "COMPLETED")}
                      />
                    </Td>
                    <Td>
                      <div className={done || cancelled ? "text-slate-400 line-through" : "text-slate-900"}>
                        {t.title}
                        {t.source === "AUTOMATION" && (
                          <span className="ml-2 no-underline"><Tooltip content={AUTOMATION_HINT}><span tabIndex={0} className="inline-flex align-middle"><Badge>Automation</Badge></span></Tooltip></span>
                        )}
                      </div>
                      {t.description && <div className="max-w-[44ch] truncate text-xs text-slate-500">{t.description}</div>}
                    </Td>
                    <Td className="max-w-[220px]"><LinkedRecord task={t} /></Td>
                    <Td className="whitespace-nowrap">{t.assignee.name}</Td>
                    <Td className={`whitespace-nowrap ${t.isOverdue ? "text-warn" : ""}`}>
                      <span title={formatDateTime(t.dueDate)}>{t.isOverdue ? formatOverdue(t.dueDate) : formatDay(t.dueDate)}</span>
                    </Td>
                    <Td><Badge tone={TASK_STATUS_TONE[t.status]} dot>{TASK_STATUS_LABEL[t.status]}</Badge></Td>
                    <Td className="w-10 pl-0">
                      <Menu
                        align="right"
                        items={menuItems(t)}
                        trigger={
                          <button type="button" aria-label={`Actions for ${t.title}`} disabled={busyId === t.id} className="press grid size-6 place-items-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-900">
                            <Icon icon={faEllipsis} />
                          </button>
                        }
                      />
                    </Td>
                  </tr>
                );
              })}
            </TBody>
          </Table>
          {meta && <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} pageSize={PAGE_SIZE} onChange={(p) => url.set({ page: p === 1 ? "" : String(p) })} />}
        </div>
      )}

      <TaskFormModal open={creating} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); toast("Task created"); reloadAll(); }} />
      {/* key resets the form when a different task is opened */}
      <TaskFormModal key={editing?.id} open={!!editing} task={editing ?? undefined} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); toast("Task updated"); reloadAll(); }} />
    </Page>
  );
}
