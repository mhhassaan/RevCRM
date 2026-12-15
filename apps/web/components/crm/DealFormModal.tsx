"use client";
import { useState, type FormEvent } from "react";
import { useCurrentUser } from "@/components/AppShell";
import { Alert, Button, Input, Modal, Select } from "@/components/ui";
import { api } from "@/lib/api";
import { errText } from "@/lib/errors";
import { STAGE_LABEL, toOptions } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import type { Company, Contact, Deal, Lead, Paginated, UserOption } from "@/lib/types";
import { faFloppyDisk, faXmark } from "@fortawesome/free-solid-svg-icons";

interface Props {
  open: boolean;
  /** Pass an existing deal to edit it; omit to create. */
  deal?: Deal;
  /** Create only: pre-select (and lock) the lead, e.g. when opened from a lead page. */
  defaultLeadId?: string;
  onClose: () => void;
  onSaved: (deal: Deal) => void;
}

/** New / edit deal dialog, shared by the deals list, deal detail and lead detail pages. */
export function DealFormModal({ open, onClose, ...rest }: Props) {
  return (
    <Modal open={open} title={rest.deal ? "Edit deal" : "New deal"} widthClass="max-w-2xl" onClose={onClose}>
      {/* Mounted only while open, so the form always starts from fresh state */}
      <DealForm onClose={onClose} {...rest} />
    </Modal>
  );
}

function DealForm({ deal, defaultLeadId, onClose, onSaved }: Omit<Props, "open">) {
  const me = useCurrentUser();
  const isAdmin = me.role === "ADMIN";
  const editing = !!deal;
  // Dropdown data: first 100 rows is plenty for this app (the API caps pageSize at 100)
  const leads = useApi<Paginated<Lead>>(editing ? null : "/leads", { pageSize: 100 });
  const companies = useApi<Paginated<Company>>("/companies", { pageSize: 100 });
  const contacts = useApi<Paginated<Contact>>("/contacts", { pageSize: 100 });
  const users = useApi<UserOption[]>(isAdmin ? "/users/options" : null);

  const [form, setForm] = useState({
    title: deal?.title ?? "",
    value: deal ? String(deal.value) : "",
    expectedCloseDate: deal?.expectedCloseDate?.slice(0, 10) ?? "",
    stage: deal?.stage ?? "NEW_OPPORTUNITY",
    leadId: deal?.leadId ?? defaultLeadId ?? "",
    companyId: deal?.companyId ?? "",
    contactId: deal?.contactId ?? "",
    ownerId: deal?.ownerId ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const common = {
      title: form.title,
      value: Number(form.value),
      expectedCloseDate: form.expectedCloseDate || null,
      // On create, omitting company/contact lets the API default them from the lead.
      // "" means the user explicitly chose "none", sent as null.
      companyId: form.companyId || (editing ? null : undefined),
      contactId: form.contactId || (editing ? null : undefined),
      ownerId: isAdmin && form.ownerId ? form.ownerId : undefined, // reps never send an owner
    };
    try {
      // The stage is only chosen on create; afterwards it changes via the stage control (keeps history)
      const saved = deal
        ? await api<Deal>(`/deals/${deal.id}`, { method: "PATCH", body: common })
        : await api<Deal>("/deals", { method: "POST", body: { ...common, leadId: form.leadId, stage: form.stage } });
      onSaved(saved);
    } catch (err) {
      setError(errText(err));
    } finally {
      setSaving(false);
    }
  }

  const none = { value: "", label: "- None -" };
  return (
    <form onSubmit={submit} className="space-y-4">
      <Input label="Title *" required value={form.title} onChange={set("title")} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Input label="Value (USD) *" type="number" min="0" step="0.01" required value={form.value} onChange={set("value")} />
        <Input label="Expected close" type="date" value={form.expectedCloseDate} onChange={set("expectedCloseDate")} />
        {!editing && <Select label="Stage" value={form.stage} onChange={set("stage")} options={toOptions(STAGE_LABEL)} />}
      </div>
      {!editing && (
        <Select
          label="Lead *"
          required
          value={form.leadId}
          onChange={set("leadId")}
          disabled={!!defaultLeadId}
          options={[
            { value: "", label: "Select a lead..." },
            ...(leads.data?.data ?? []).map((l) => ({ value: l.id, label: l.name })),
            // keep the locked lead visible even before the list has loaded
            ...(defaultLeadId && !leads.data?.data.some((l) => l.id === defaultLeadId) ? [{ value: defaultLeadId, label: "This lead" }] : []),
          ]}
        />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label="Company" value={form.companyId} onChange={set("companyId")}
          options={[{ ...none, label: editing ? "- None -" : "- Same as lead -" }, ...(companies.data?.data ?? []).map((c) => ({ value: c.id, label: c.name }))]} />
        <Select label="Contact" value={form.contactId} onChange={set("contactId")}
          options={[{ ...none, label: editing ? "- None -" : "- Same as lead -" }, ...(contacts.data?.data ?? []).map((c) => ({ value: c.id, label: `${c.firstName} ${c.lastName}` }))]} />
      </div>
      {isAdmin && (
        <Select label="Owner" value={form.ownerId} onChange={set("ownerId")}
          options={[{ value: "", label: editing ? "- Keep current -" : "- Lead's owner -" }, ...(users.data ?? []).map((u) => ({ value: u.id, label: u.name }))]} />
      )}
      {error && <Alert>{error}</Alert>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose} icon={faXmark}>Cancel</Button>
        <Button type="submit" disabled={saving} icon={faFloppyDisk}>{saving ? "Saving..." : editing ? "Save changes" : "Create deal"}</Button>
      </div>
    </form>
  );
}
