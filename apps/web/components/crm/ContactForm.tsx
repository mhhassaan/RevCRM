"use client";
import { useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import { errText } from "@/lib/errors";
import type { Company, Contact } from "@/lib/types";
import { Alert, Button, Input, SearchSelect } from "@/components/ui";

export function ContactForm({ contact, onSaved, onCancel }: { contact?: Contact; onSaved: (c: Contact) => void; onCancel: () => void }) {
  const [form, setForm] = useState({
    firstName: contact?.firstName ?? "",
    lastName: contact?.lastName ?? "",
    email: contact?.email ?? "",
    phone: contact?.phone ?? "",
    jobTitle: contact?.jobTitle ?? "",
    companyId: contact?.companyId ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const body = { ...form, companyId: form.companyId || null };
    try {
      const saved = contact
        ? await api<Contact>(`/contacts/${contact.id}`, { method: "PATCH", body })
        : await api<Contact>("/contacts", { method: "POST", body });
      onSaved(saved);
    } catch (err) {
      setError(errText(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="First name" required value={form.firstName} onChange={set("firstName")} />
        <Input label="Last name" required value={form.lastName} onChange={set("lastName")} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Email" type="email" value={form.email} onChange={set("email")} />
        <Input label="Phone" value={form.phone} onChange={set("phone")} />
      </div>
      <Input label="Job title" value={form.jobTitle} onChange={set("jobTitle")} />
      <SearchSelect<Company>
        label="Company"
        noun="company"
        nounPlural="companies"
        endpoint="/companies"
        value={form.companyId}
        onChange={(id) => setForm((f) => ({ ...f, companyId: id }))}
        initialLabel={contact?.company?.name}
        getLabel={(c) => c.name}
        getSub={(c) => c.industry ?? undefined}
        placeholder="None"
        clearable
      />
      {error && <Alert>{error}</Alert>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? "Saving..." : contact ? "Save changes" : "Create contact"}</Button>
      </div>
    </form>
  );
}
