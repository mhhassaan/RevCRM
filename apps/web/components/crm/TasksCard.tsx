"use client";
import { useState } from "react";
import { Alert, Badge, Button, Card } from "@/components/ui";
import { api } from "@/lib/api";
import { errText } from "@/lib/errors";
import { formatDate, isTaskOverdue } from "@/lib/format";
import type { Task, TaskLite } from "@/lib/types";
import { TaskFormModal, type TaskLink } from "./TaskFormModal";
import { faBan, faCheck, faCircleCheck, faClock, faListCheck, faPlus, faRobot } from "@fortawesome/free-solid-svg-icons";

interface Props {
  tasks: TaskLite[];
  /** Prefilled link for "Add task" (the record whose page this is on). */
  link: TaskLink;
  /** Called after any change so the page can reload its data. */
  onChanged: () => void;
}

/** Tasks of one lead / deal / contact: inline "mark complete" and an "Add task" button. */
export function TasksCard({ tasks, link, onChanged }: Props) {
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function complete(id: string) {
    setBusyId(id);
    setError(null);
    try {
      await api<Task>(`/tasks/${id}`, { method: "PATCH", body: { status: "COMPLETED" } });
      onChanged();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card title={`Tasks (${tasks.length})`} icon={faListCheck}>
      <div className="mb-3 flex justify-end">
        <Button size="sm" variant="secondary" onClick={() => setAdding(true)} icon={faPlus}>Add task</Button>
      </div>
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}
      {tasks.length === 0 ? <p className="text-sm text-slate-500">No tasks yet.</p> : (
        <ul className="divide-y divide-slate-100">
          {tasks.map((t) => {
            const overdue = isTaskOverdue(t);
            return (
              <li key={t.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="flex items-center gap-2">
                  <span className={t.status === "PENDING" ? "text-slate-900" : "text-slate-400 line-through"}>{t.title}</span>
                  {t.source === "AUTOMATION" && <Badge tone="purple" icon={faRobot}>Automation</Badge>}
                </span>
                <span className="flex shrink-0 items-center gap-3">
                  <span className={overdue ? "font-medium text-red-600" : "text-slate-500"}>
                    {t.assignee.name} - due {formatDate(t.dueDate)}
                  </span>
                  {overdue && <Badge tone="red" icon={faClock}>Overdue</Badge>}
                  {t.status === "PENDING" ? (
                    <Button size="sm" variant="secondary" disabled={busyId === t.id} onClick={() => complete(t.id)} icon={faCheck}>Complete</Button>
                  ) : (
                    <Badge tone={t.status === "COMPLETED" ? "green" : "gray"} icon={t.status === "COMPLETED" ? faCircleCheck : faBan}>{t.status === "COMPLETED" ? "Done" : "Cancelled"}</Badge>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <TaskFormModal open={adding} link={link} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); onChanged(); }} />
    </Card>
  );
}
