"use client";
import Link from "next/link";
import { Suspense, useState } from "react";
import { useCurrentUser } from "@/components/AppShell";
import { TaskFormModal } from "@/components/crm/TaskFormModal";
import { Alert, Badge, Button, EmptyState, Loading, Pagination, Select, Table, TBody, Td, Th, THead } from "@/components/ui";
import { api } from "@/lib/api";
import { errText } from "@/lib/errors";
import { formatDateTime, TASK_STATUS_LABEL, TASK_STATUS_TONE, toOptions } from "@/lib/format";
import { useApi, useUrlState } from "@/lib/hooks";
import { ExportCsvButton } from "@/components/crm/ExportCsvButton";
import type { Paginated, Task, TaskStatus, UserOption } from "@/lib/types";
import { faCheck, faClock, faListCheck, faPen, faPlus, faRobot, faRotateLeft, faXmark } from "@fortawesome/free-solid-svg-icons";

// useSearchParams needs a Suspense boundary in the App Router
export default function TasksPage() {
  return (
    <Suspense fallback={<Loading />}>
      <TasksList />
    </Suspense>
  );
}

const TABS = [
  { view: "upcoming", label: "Upcoming" },
  { view: "overdue", label: "Overdue" },
  { view: "all", label: "All" },
] as const;

/** The record a task is about, as a link. */
function LinkedRecord({ task }: { task: Task }) {
  const cls = "text-indigo-600 hover:underline";
  if (task.deal) return <span><span className="text-slate-400">Deal: </span><Link className={cls} href={`/deals/${task.deal.id}`}>{task.deal.title}</Link></span>;
  if (task.lead) return <span><span className="text-slate-400">Lead: </span><Link className={cls} href={`/leads/${task.lead.id}`}>{task.lead.name}</Link></span>;
  if (task.contact) return <span><span className="text-slate-400">Contact: </span><Link className={cls} href={`/contacts/${task.contact.id}`}>{task.contact.name}</Link></span>;
  return <span className="text-slate-400">-</span>;
}

function TasksList() {
  const me = useCurrentUser();
  const isAdmin = me.role === "ADMIN";
  const url = useUrlState();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const view = (url.get("view") || "upcoming") as (typeof TABS)[number]["view"];
  const page = Number(url.get("page")) || 1;
  const sortOrder = url.get("sortOrder") || "asc";

  const tasks = useApi<Paginated<Task>>("/tasks", {
    view,
    // The API ignores `status` for upcoming/overdue (they imply PENDING), so only send it on "All"
    status: view === "all" ? url.get("status") : undefined,
    assigneeId: isAdmin ? url.get("assigneeId") : undefined,
    sortBy: "dueDate", sortOrder, page, pageSize: 15,
  });
  const users = useApi<UserOption[]>(isAdmin ? "/users/options" : null);
  const exportQuery = {
    view,
    status: view === "all" ? url.get("status") : undefined,
    assigneeId: isAdmin ? url.get("assigneeId") : undefined,
    sortBy: "dueDate", sortOrder,
  };
  const filter = (key: string) => (e: { target: { value: string } }) => url.set({ [key]: e.target.value, page: "" });

  async function setStatus(task: Task, status: TaskStatus) {
    setBusyId(task.id);
    setActionError(null);
    try {
      await api(`/tasks/${task.id}`, { method: "PATCH", body: { status } });
      tasks.reload();
    } catch (e) {
      setActionError(errText(e));
    } finally {
      setBusyId(null);
    }
  }

  const rows = tasks.data?.data ?? [];
  const hasFilters = !!(url.get("status") && view === "all") || !!url.get("assigneeId");

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <h1 className="text-2xl font-semibold text-slate-900">Tasks</h1>
        <div className="flex flex-wrap items-start justify-end gap-2">
          <ExportCsvButton path="/tasks/export" query={exportQuery} />
          <Button onClick={() => setCreating(true)} icon={faPlus}>New task</Button>
        </div>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex gap-1 rounded-lg bg-slate-100 p-1" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.view}
              role="tab"
              aria-selected={view === t.view}
              onClick={() => url.set({ view: t.view === "upcoming" ? "" : t.view, page: "" })}
              className={`rounded-md px-4 py-1.5 text-sm font-medium ${view === t.view ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          {view === "all" && (
            <div className="w-40">
              <Select aria-label="Status" value={url.get("status")} onChange={filter("status")} options={[{ value: "", label: "All statuses" }, ...toOptions(TASK_STATUS_LABEL)]} />
            </div>
          )}
          {isAdmin && (
            <div className="w-44">
              <Select
                aria-label="Assignee"
                value={url.get("assigneeId")}
                onChange={filter("assigneeId")}
                options={[{ value: "", label: "All assignees" }, ...(users.data ?? []).map((u) => ({ value: u.id, label: u.name }))]}
              />
            </div>
          )}
          {hasFilters && <Button variant="ghost" size="sm" onClick={() => url.set({ status: "", assigneeId: "", page: "" })} icon={faXmark}>Clear filters</Button>}
        </div>
      </div>

      {tasks.error && <Alert>{tasks.error}</Alert>}
      {actionError && <Alert>{actionError}</Alert>}
      {tasks.loading && !tasks.data && <Loading />}

      {tasks.data && rows.length === 0 && (
        <EmptyState
          icon={faListCheck}
          title={view === "overdue" ? "Nothing overdue" : view === "upcoming" ? "No upcoming tasks" : "No tasks found"}
          hint={view === "overdue" ? "You are all caught up." : "Create a task to keep track of your next steps."}
          action={<Button onClick={() => setCreating(true)} icon={faPlus}>New task</Button>}
        />
      )}

      {rows.length > 0 && (
        <div className={tasks.loading ? "opacity-60 transition-opacity" : ""}>
          <Table>
            <THead>
              <tr>
                <Th>Title</Th>
                <Th>
                  <button className="inline-flex items-center gap-1 font-semibold uppercase" onClick={() => url.set({ sortOrder: sortOrder === "asc" ? "desc" : "asc", page: "" })}>
                    Due {sortOrder === "asc" ? "↑" : "↓"}
                  </button>
                </Th>
                <Th>Linked to</Th>
                <Th>Assignee</Th>
                <Th>Status</Th>
                <Th>Actions</Th>
              </tr>
            </THead>
            <TBody>
              {rows.map((t) => (
                <tr key={t.id} className={t.isOverdue ? "bg-red-50" : ""}>
                  <Td>
                    <span className={t.status === "PENDING" ? "font-medium text-slate-900" : "text-slate-400 line-through"}>{t.title}</span>
                  </Td>
                  <Td>
                    <span className={t.isOverdue ? "font-medium text-red-700" : ""}>{formatDateTime(t.dueDate)}</span>
                    {t.isOverdue && <span className="ml-2"><Badge tone="red" icon={faClock}>Overdue</Badge></span>}
                    {t.source === "AUTOMATION" && <span className="ml-2"><Badge tone="purple" icon={faRobot}>Automation</Badge></span>}
                  </Td>
                  <Td><LinkedRecord task={t} /></Td>
                  <Td>{t.assignee.name}</Td>
                  <Td><Badge tone={TASK_STATUS_TONE[t.status]}>{TASK_STATUS_LABEL[t.status]}</Badge></Td>
                  <Td>
                    <div className="flex gap-1">
                      {t.status === "PENDING" && (
                        <>
                          <Button size="sm" variant="secondary" disabled={busyId === t.id} onClick={() => setStatus(t, "COMPLETED")} icon={faCheck}>Complete</Button>
                          <Button size="sm" variant="ghost" disabled={busyId === t.id} onClick={() => setStatus(t, "CANCELLED")} icon={faXmark}>Cancel</Button>
                        </>
                      )}
                      {t.status !== "PENDING" && (
                        <Button size="sm" variant="ghost" disabled={busyId === t.id} onClick={() => setStatus(t, "PENDING")} icon={faRotateLeft}>Reopen</Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => setEditing(t)} icon={faPen}>Edit</Button>
                    </div>
                  </Td>
                </tr>
              ))}
            </TBody>
          </Table>
          <Pagination page={tasks.data!.meta.page} totalPages={tasks.data!.meta.totalPages} total={tasks.data!.meta.total} onChange={(p) => url.set({ page: p === 1 ? "" : String(p) })} />
        </div>
      )}

      <TaskFormModal open={creating} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); tasks.reload(); }} />
      {/* key resets the form when a different task is opened */}
      <TaskFormModal key={editing?.id} open={!!editing} task={editing ?? undefined} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); tasks.reload(); }} />
    </div>
  );
}
