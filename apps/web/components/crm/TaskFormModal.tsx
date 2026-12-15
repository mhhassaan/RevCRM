"use client";
import { useState, type FormEvent } from "react";
import { useCurrentUser } from "@/components/AppShell";
import { Alert, Button, Input, Modal, Select, Textarea } from "@/components/ui";
import { api } from "@/lib/api";
import { errText } from "@/lib/errors";
import { fromLocalInput, TASK_STATUS_LABEL, toLocalInput, toOptions } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import type { Contact, Deal, Lead, Paginated, Task, TaskStatus, UserOption } from "@/lib/types";
import { faFloppyDisk, faXmark } from "@fortawesome/free-solid-svg-icons";

/** Which record a new task is attached to. Setting one of these locks the link (prefilled from a detail page). */
export interface TaskLink {
  leadId?: string;
  dealId?: string;
  contactId?: string;
}

interface Props {
  open: boolean;
  /** Edit an existing task (links cannot change); omit to create. */
  task?: Task;
  /** Create only: prefilled link, e.g. the lead page passes { leadId }. Omit to let the user pick. */
  link?: TaskLink;
  onClose: () => void;
  onSaved: (task: Task) => void;
}

export function TaskFormModal({ open, onClose, ...rest }: Props) {
  return (
    <Modal open={open} title={rest.task ? "Edit task" : "New task"} widthClass="max-w-xl" onClose={onClose}>
      <TaskForm onClose={onClose} {...rest} />
    </Modal>
  );
}

type LinkType = "leadId" | "dealId" | "contactId";
const LINK_LABEL: Record<LinkType, string> = { leadId: "Lead", dealId: "Deal", contactId: "Contact" };

function TaskForm({ task, link, onClose, onSaved }: Omit<Props, "open">) {
  const me = useCurrentUser();
  const isAdmin = me.role === "ADMIN";
  const editing = !!task;
  const locked = !!(link && (link.leadId || link.dealId || link.contactId)); // opened from a record page

  const prefilled = (Object.keys(LINK_LABEL) as LinkType[]).find((k) => link?.[k]);
  const [linkType, setLinkType] = useState<LinkType>(prefilled ?? "leadId");
  const [linkId, setLinkId] = useState(prefilled ? link![prefilled]! : "");

  // Only load the dropdown for the chosen link type (and only when the user must pick)
  const pick = !editing && !locked;
  const leads = useApi<Paginated<Lead>>(pick && linkType === "leadId" ? "/leads" : null, { pageSize: 100 });
  const deals = useApi<Paginated<Deal>>(pick && linkType === "dealId" ? "/deals" : null, { pageSize: 100 });
  const contacts = useApi<Paginated<Contact>>(pick && linkType === "contactId" ? "/contacts" : null, { pageSize: 100 });
  const users = useApi<UserOption[]>(isAdmin ? "/users/options" : null);

  // Lazy initial state: runs once on mount (the default due date is "tomorrow")
  const [form, setForm] = useState(() => ({
    title: task?.title ?? "",
    description: task?.description ?? "",
    dueDate: toLocalInput(task ? new Date(task.dueDate) : new Date(Date.now() + 86_400_000)),
    status: (task?.status ?? "PENDING") as TaskStatus,
    assigneeId: task?.assigneeId ?? "",
  }));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  const options =
    linkType === "leadId" ? (leads.data?.data ?? []).map((l) => ({ value: l.id, label: l.name }))
    : linkType === "dealId" ? (deals.data?.data ?? []).map((d) => ({ value: d.id, label: d.title }))
    : (contacts.data?.data ?? []).map((c) => ({ value: c.id, label: `${c.firstName} ${c.lastName}` }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const common = {
      title: form.title,
      description: form.description,
      dueDate: fromLocalInput(form.dueDate),
      assigneeId: isAdmin && form.assigneeId ? form.assigneeId : undefined, // reps are assigned automatically
    };
    try {
      const saved = task
        ? await api<Task>(`/tasks/${task.id}`, { method: "PATCH", body: { ...common, status: form.status } })
        : await api<Task>("/tasks", { method: "POST", body: { ...common, [linkType]: linkId || undefined } });
      onSaved(saved);
    } catch (err) {
      setError(errText(err)); // e.g. "A task must be linked to a lead, a deal or a contact"
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Input label="Title *" required value={form.title} onChange={set("title")} />
      <Textarea label="Description" value={form.description} onChange={set("description")} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Due *" type="datetime-local" required value={form.dueDate} onChange={set("dueDate")} />
        {editing && <Select label="Status" value={form.status} onChange={set("status")} options={toOptions(TASK_STATUS_LABEL)} />}
      </div>
      {pick && (
        <div className="grid gap-4 sm:grid-cols-3">
          <Select
            label="Link to"
            value={linkType}
            onChange={(e) => { setLinkType(e.target.value as LinkType); setLinkId(""); }}
            options={(Object.keys(LINK_LABEL) as LinkType[]).map((k) => ({ value: k, label: LINK_LABEL[k] }))}
          />
          <div className="sm:col-span-2">
            <Select
              label={`${LINK_LABEL[linkType]} *`}
              required
              value={linkId}
              onChange={(e) => setLinkId(e.target.value)}
              options={[{ value: "", label: `Select a ${LINK_LABEL[linkType].toLowerCase()}...` }, ...options]}
            />
          </div>
        </div>
      )}
      {isAdmin && (
        <Select label="Assignee" value={form.assigneeId} onChange={set("assigneeId")}
          options={[{ value: "", label: editing ? "- Keep current -" : "- Me -" }, ...(users.data ?? []).map((u) => ({ value: u.id, label: u.name }))]} />
      )}
      {error && <Alert>{error}</Alert>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose} icon={faXmark}>Cancel</Button>
        <Button type="submit" disabled={saving} icon={faFloppyDisk}>{saving ? "Saving..." : editing ? "Save changes" : "Create task"}</Button>
      </div>
    </form>
  );
}
