"use client";
import { useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import { errText } from "@/lib/errors";
import { useApi } from "@/lib/hooks";
import type { Company, Contact, Paginated } from "@/lib/types";
import { Alert, Button, Input, Select } from "@/components/ui";
import { faFloppyDisk, faXmark } from "@fortawesome/free-solid-svg-icons";

export function ContactForm({ contact, onSaved, onCancel }: { contact?: Contact; onSaved: (c: Contact) => void; onCancel: () => void }) {
  const companies = useApi<Paginated<Company>>("/companies", { pageSize: 100, sortBy: "name" });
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
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="First name *" required value={form.firstName} onChange={set("firstName")} />
        <Input label="Last name *" required value={form.lastName} onChange={set("lastName")} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Email" type="email" value={form.email} onChange={set("email")} />
        <Input label="Phone" value={form.phone} onChange={set("phone")} />
      </div>
      <Input label="Job title" value={form.jobTitle} onChange={set("jobTitle")} />
      <Select
        label="Company"
        value={form.companyId}
        onChange={set("companyId")}
        options={[{ value: "", label: "- None -" }, ...(companies.data?.data ?? []).map((c) => ({ value: c.id, label: c.name }))]}
      />
      {error && <Alert>{error}</Alert>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel} icon={faXmark}>Cancel</Button>
        <Button type="submit" disabled={saving} icon={faFloppyDisk}>{saving ? "Saving..." : contact ? "Save changes" : "Create contact"}</Button>
      </div>
    </form>
  );
}
