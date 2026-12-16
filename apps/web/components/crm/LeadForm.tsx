"use client";
import { useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import { errText } from "@/lib/errors";
import { PRIORITY_LABEL, SOURCE_LABEL, STATUS_LABEL, toOptions } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import type { Company, Lead, LeadSource, LeadStatus, Priority, UserOption } from "@/lib/types";
import { useCurrentUser } from "@/components/AppShell";
import { Alert, Button, Input, SearchSelect, Select, Textarea } from "@/components/ui";

interface Props {
  /** Pass an existing lead to edit it; omit to create. */
  lead?: Lead;
  onSaved: (lead: Lead) => void;
  onCancel: () => void;
}

/** Create / edit form for a lead. Used inside a Modal on the list and detail pages. */
export function LeadForm({ lead, onSaved, onCancel }: Props) {
  const me = useCurrentUser();
  const isAdmin = me.role === "ADMIN";
  const users = useApi<UserOption[]>(isAdmin ? "/users/options" : null);

  const [form, setForm] = useState({
    name: lead?.name ?? "",
    email: lead?.email ?? "",
    phone: lead?.phone ?? "",
    companyName: lead?.companyName ?? "",
    companyId: lead?.companyId ?? "",
    source: (lead?.source ?? "OTHER") as LeadSource,
    status: (lead?.status ?? "NEW") as LeadStatus,
    priority: (lead?.priority ?? "MEDIUM") as Priority,
    ownerId: lead?.ownerId ?? "",
    notes: lead?.notes ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    // Empty strings become null so the API clears the field; ids must be null, not ""
    const body: Record<string, unknown> = {
      ...form,
      companyId: form.companyId || null,
      ownerId: isAdmin ? form.ownerId || null : undefined, // reps never send an owner
    };
    try {
      const saved = lead
        ? await api<Lead>(`/leads/${lead.id}`, { method: "PATCH", body })
        : await api<Lead>("/leads", { method: "POST", body });
      onSaved(saved);
    } catch (err) {
      setError(errText(err)); // e.g. "email must be an email"
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3.5">
      <Input label="Name" required value={form.name} onChange={set("name")} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Email" type="email" value={form.email} onChange={set("email")} />
        <Input label="Phone" value={form.phone} onChange={set("phone")} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Company name" value={form.companyName} onChange={set("companyName")} />
        <SearchSelect<Company>
          label="Linked company"
          noun="company"
          nounPlural="companies"
          endpoint="/companies"
          value={form.companyId}
          onChange={(id) => setForm((f) => ({ ...f, companyId: id }))}
          initialLabel={lead?.company?.name}
          getLabel={(c) => c.name}
          getSub={(c) => c.industry ?? undefined}
          placeholder="None"
          clearable
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Select label="Source" value={form.source} onChange={set("source")} options={toOptions(SOURCE_LABEL)} />
        <Select label="Status" value={form.status} onChange={set("status")} options={toOptions(STATUS_LABEL)} />
        <Select label="Priority" value={form.priority} onChange={set("priority")} options={toOptions(PRIORITY_LABEL)} />
      </div>
      {isAdmin && (
        <Select
          label="Owner"
          value={form.ownerId}
          onChange={set("ownerId")}
          hint={form.ownerId ? undefined : "Automatic tasks go to you until the lead has an owner."}
          options={[{ value: "", label: "Unassigned" }, ...(users.data ?? []).map((u) => ({ value: u.id, label: u.name }))]}
        />
      )}
      <Textarea label="Notes" value={form.notes} onChange={set("notes")} />
      {error && <Alert>{error}</Alert>}
      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? "Saving..." : lead ? "Save changes" : "Create lead"}</Button>
      </div>
    </form>
  );
}
