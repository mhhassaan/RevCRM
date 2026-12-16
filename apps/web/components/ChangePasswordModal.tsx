"use client";
import { useState, type FormEvent } from "react";
import { Alert, Button, Input, Modal, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { errText } from "@/lib/errors";

/** The signed-in user changes their own password. The API sends back a fresh cookie, so this session carries on. */
export function ChangePasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} title="Change password" onClose={onClose}>
      {/* the modal renders nothing while closed, so the fields start empty every time */}
      <ChangePasswordForm onClose={onClose} />
    </Modal>
  );
}

function ChangePasswordForm({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  const mismatch = form.confirm !== "" && form.confirm !== form.newPassword;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (form.newPassword !== form.confirm) { setError("The new passwords do not match."); return; }
    setSaving(true);
    setError(null);
    try {
      await api("/auth/change-password", { method: "POST", body: { currentPassword: form.currentPassword, newPassword: form.newPassword } });
      toast("Password changed. Your other sessions were signed out.");
      onClose();
    } catch (err) {
      setError(errText(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2.5">
      <Input label="Current password" type="password" required autoComplete="current-password" value={form.currentPassword} onChange={set("currentPassword")} />
      <Input label="New password" type="password" required minLength={8} maxLength={72} autoComplete="new-password" hint="At least 8 characters." value={form.newPassword} onChange={set("newPassword")} />
      <Input label="Confirm new password" type="password" required autoComplete="new-password" error={mismatch ? "The passwords do not match." : null} value={form.confirm} onChange={set("confirm")} />
      {error && <Alert>{error}</Alert>}
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? "Saving..." : "Change password"}</Button>
      </div>
    </form>
  );
}
