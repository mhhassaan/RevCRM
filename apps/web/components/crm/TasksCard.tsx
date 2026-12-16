"use client";
import { useState } from "react";
import { Alert, Badge, Button, Card, Tooltip, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { errText } from "@/lib/errors";
import { formatDay, formatOverdue, isTaskOverdue } from "@/lib/format";
import { notifyTasksChanged } from "@/lib/hooks";
import type { Task, TaskLite } from "@/lib/types";
import { TaskFormModal, type TaskLink } from "./TaskFormModal";
import { faPlus } from "@fortawesome/free-solid-svg-icons";

interface Props {
  tasks: TaskLite[];
  /** Prefilled link for "Add task" (the record whose page this is on). */
  link: TaskLink;
  /** Called after any change so the page can reload its data. */
  onChanged: () => void;
  /** Render without the surrounding Card (used inside tabs). */
  bare?: boolean;
  /** Controlled "Add task" dialog: pass both to open it from elsewhere (e.g. the tab bar) and hide the inline button. */
  addOpen?: boolean;
  onAddOpenChange?: (open: boolean) => void;
  /** false on archived records: no "Add task" button (the API refuses it too). Default true. */
  canAdd?: boolean;
}

/** The "Created when ..." hint for rule-made tasks. */
export const AUTOMATION_HINT = "Created automatically by an automation rule";

/** Tasks of one lead / deal / contact: tick to complete, untick to reopen, "Add task" dialog. */
export function TasksCard({ tasks, link, onChanged, bare, addOpen, onAddOpenChange, canAdd = true }: Props) {
  const toast = useToast();
  const [localAdding, setLocalAdding] = useState(false);
  const controlled = onAddOpenChange !== undefined;
  const adding = controlled ? !!addOpen : localAdding;
  const setAdding = controlled ? onAddOpenChange : setLocalAdding;
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function setStatus(t: TaskLite, status: "COMPLETED" | "PENDING") {
    setBusyId(t.id);
    setError(null);
    try {
      await api<Task>(`/tasks/${t.id}`, { method: "PATCH", body: { status } });
      toast(status === "COMPLETED" ? "Task completed" : "Task reopened");
      notifyTasksChanged();
      onChanged();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusyId(null);
    }
  }

  const content = (
    <>
      {!controlled && canAdd && (
        <div className="mb-2 flex justify-end">
          <Button size="sm" variant="secondary" onClick={() => setAdding(true)} icon={faPlus}>Add task</Button>
        </div>
      )}
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}
      {tasks.length === 0 ? <p className="py-6 text-center text-slate-500">No tasks yet.</p> : (
        <ul>
          {tasks.map((t) => {
            const done = t.status === "COMPLETED";
            const cancelled = t.status === "CANCELLED";
            const overdue = isTaskOverdue(t);
            const canUpdate = t.canUpdate !== false; // only the assignee (or an admin) may change a task
            return (
              <li key={t.id} className="flex items-center gap-2.5 border-b border-slate-100 px-1.5 py-2 last:border-b-0">
                {canUpdate ? (
                  <input
                    type="checkbox"
                    className="size-[15px] shrink-0 accent-indigo-600"
                    checked={done}
                    disabled={cancelled || busyId === t.id}
                    aria-label={`${done ? "Reopen" : "Complete"}: ${t.title}`}
                    onChange={() => setStatus(t, done ? "PENDING" : "COMPLETED")}
                  />
                ) : <span className="size-[15px] shrink-0" aria-hidden />}
                <span className={`min-w-0 flex-1 ${done || cancelled ? "text-slate-400 line-through" : ""}`}>
                  {t.title}
                  {t.source === "AUTOMATION" && (
                    <span className="ml-2 no-underline"><Tooltip content={AUTOMATION_HINT}><span tabIndex={0} className="inline-flex"><Badge>Automation</Badge></span></Tooltip></span>
                  )}
                  {cancelled && <span className="ml-2 no-underline"><Badge>Cancelled</Badge></span>}
                  {!canUpdate && <span className="ml-2 text-xs text-slate-500 no-underline">Assigned to {t.assignee.name}</span>}
                </span>
                <span className={`whitespace-nowrap text-xs ${overdue ? "text-warn" : "text-slate-500"}`}>
                  {done ? "Done" : cancelled ? "" : overdue ? formatOverdue(t.dueDate) : formatDay(t.dueDate)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <TaskFormModal open={adding} link={link} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); toast("Task added"); notifyTasksChanged(); onChanged(); }} />
    </>
  );
  if (bare) return content;
  return <Card title={`Tasks (${tasks.length})`}>{content}</Card>;
}
