"use client";
import { useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import { errText } from "@/lib/errors";
import type { Company } from "@/lib/types";
import { Alert, Button, Input } from "@/components/ui";
import { faFloppyDisk, faXmark } from "@fortawesome/free-solid-svg-icons";

export function CompanyForm({ company, onSaved, onCancel }: { company?: Company; onSaved: (c: Company) => void; onCancel: () => void }) {
  const [form, setForm] = useState({ name: company?.name ?? "", website: company?.website ?? "", industry: company?.industry ?? "" });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const saved = company
        ? await api<Company>(`/companies/${company.id}`, { method: "PATCH", body: form })
        : await api<Company>("/companies", { method: "POST", body: form });
      onSaved(saved);
    } catch (err) {
      setError(errText(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Input label="Name *" required value={form.name} onChange={set("name")} />
      <Input label="Website (include https://)" placeholder="https://example.com" value={form.website} onChange={set("website")} />
      <Input label="Industry" value={form.industry} onChange={set("industry")} />
      {error && <Alert>{error}</Alert>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel} icon={faXmark}>Cancel</Button>
        <Button type="submit" disabled={saving} icon={faFloppyDisk}>{saving ? "Saving..." : company ? "Save changes" : "Create company"}</Button>
      </div>
    </form>
  );
}
