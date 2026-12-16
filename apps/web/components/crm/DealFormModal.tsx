"use client";
import { useState, type FormEvent } from "react";
import { useCurrentUser } from "@/components/AppShell";
import { Alert, Button, Input, Modal, SearchSelect, Select } from "@/components/ui";
import { api } from "@/lib/api";
import { errText } from "@/lib/errors";
import { STAGE_LABEL, toOptions } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import type { Company, Contact, Deal, Lead, UserOption } from "@/lib/types";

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

  return (
    <form onSubmit={submit} className="space-y-3">
      <Input label="Title" required value={form.title} onChange={set("title")} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Input label="Value (USD)" type="number" min="0" step="0.01" required value={form.value} onChange={set("value")} />
        <Input label="Expected close date" type="date" value={form.expectedCloseDate} onChange={set("expectedCloseDate")} />
        {!editing && <Select label="Stage" value={form.stage} onChange={set("stage")} options={toOptions(STAGE_LABEL)} />}
      </div>
      {!editing && (
        <SearchSelect<Lead>
          label="Linked lead"
          required
          noun="lead"
          endpoint="/leads"
          value={form.leadId}
          onChange={(id) => setForm((f) => ({ ...f, leadId: id }))}
          disabled={!!defaultLeadId}
          getLabel={(l) => l.name}
          getSub={(l) => l.company?.name ?? l.companyName ?? undefined}
          placeholder="Search leads by name, company, email"
        />
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <SearchSelect<Company>
          label="Company"
          noun="company"
          nounPlural="companies"
          endpoint="/companies"
          value={form.companyId}
          onChange={(id) => setForm((f) => ({ ...f, companyId: id }))}
          initialLabel={deal?.company?.name}
          getLabel={(c) => c.name}
          getSub={(c) => c.industry ?? undefined}
          placeholder={editing ? "None" : "Same as lead"}
          clearable
        />
        <SearchSelect<Contact>
          label="Contact"
          noun="contact"
          endpoint="/contacts"
          value={form.contactId}
          onChange={(id) => setForm((f) => ({ ...f, contactId: id }))}
          getLabel={(c) => `${c.firstName} ${c.lastName}`}
          getSub={(c) => c.company?.name ?? c.email ?? undefined}
          placeholder={editing ? "None" : "Same as lead"}
          clearable
        />
      </div>
      {isAdmin && (
        <Select label="Owner" value={form.ownerId} onChange={set("ownerId")}
          options={[{ value: "", label: editing ? "Keep current" : "Lead's owner" }, ...(users.data ?? []).map((u) => ({ value: u.id, label: u.name }))]} />
      )}
      {error && <Alert>{error}</Alert>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? "Saving..." : editing ? "Save changes" : "Create deal"}</Button>
      </div>
    </form>
  );
}
