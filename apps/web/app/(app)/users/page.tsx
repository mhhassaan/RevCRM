"use client";
import { Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import { faPlus } from "@fortawesome/free-solid-svg-icons";
import { api } from "@/lib/api";
import type { Paginated, Role, User } from "@/lib/types";
import { useCurrentUser } from "@/components/AppShell";
import { Page } from "@/components/Page";
import { PageHeader } from "@/components/PageHeader";
import { Alert, Badge, Button, ConfirmDialog, EmptyState, Input, Modal, Pagination, Select, Table, Tooltip, TBody, Td, Th, THead, useToast } from "@/components/ui";
import { errText } from "@/lib/errors";
import { initials } from "@/lib/format";
import { useOnNewParam } from "@/lib/hooks";

const PAGE_SIZE = 10;

export default function UsersPage() {
  return (
    <Suspense>
      <Users />
    </Suspense>
  );
}

function Users() {
  const me = useCurrentUser();
  const toast = useToast();
  const [result, setResult] = useState<Paginated<User> | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [target, setTarget] = useState<User | null>(null); // user pending activate / deactivate confirmation
  const [editing, setEditing] = useState<User | null>(null);
  const [resetting, setResetting] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);
  useOnNewParam(() => setShowCreate(true));

  const load = useCallback(() => {
    api<Paginated<User>>("/users", { query: { search, page, pageSize: PAGE_SIZE } })
      .then((r) => { setResult(r); setError(null); })
      .catch((e) => setError(errText(e)));
  }, [search, page]);

  // Debounce so we don't hit the API on every keystroke
  useEffect(() => {
    if (me.role !== "ADMIN") return;
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load, me.role]);

  if (me.role !== "ADMIN") {
    return <Page><PageHeader title="Users" /><p className="text-slate-600">Only administrators can manage users.</p></Page>;
  }

  async function confirmToggle() {
    if (!target) return;
    setBusy(true);
    try {
      await api(`/users/${target.id}/status`, { method: "PATCH", body: { isActive: !target.isActive } });
      toast(`${target.name} ${target.isActive ? "deactivated" : "activated"}`);
      setTarget(null);
      load();
    } catch (e) {
      setError(errText(e));
      setTarget(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page>
      <PageHeader title="Users" actions={<Button icon={faPlus} onClick={() => setShowCreate(true)}>New user</Button>} />
      <div className="mb-3 flex items-center gap-3">
        <div className="w-64">
          <Input aria-label="Search users" placeholder="Search name or email" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        {result && <span className="text-xs text-slate-500">{result.meta.total} {result.meta.total === 1 ? "user" : "users"}</span>}
      </div>
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}

      <Table>
        <THead>
          <tr><Th>Name</Th><Th>Email</Th><Th>Role</Th><Th>Status</Th><Th className="text-right">Actions</Th></tr>
        </THead>
        <TBody>
          {result?.data.map((u) => {
            const self = u.id === me.id; // the API also blocks self-deactivation
            const button = (
              <Button size="sm" variant="secondary" disabled={self} onClick={() => setTarget(u)}>
                {u.isActive ? "Deactivate" : "Activate"}
              </Button>
            );
            return (
              <tr key={u.id}>
                <Td>
                  <span className="inline-flex items-center gap-2.5">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-slate-100 text-[11px] font-semibold text-slate-700">{initials(u.name)}</span>
                    <span className="font-medium text-slate-900">{u.name}</span>
                    {self && <Badge>You</Badge>}
                  </span>
                </Td>
                <Td className="text-slate-500">{u.email}</Td>
                <Td>{u.role === "ADMIN" ? "Admin" : "Sales rep"}</Td>
                <Td><Badge tone={u.isActive ? "green" : "gray"} dot>{u.isActive ? "Active" : "Inactive"}</Badge></Td>
                <Td className="text-right">
                  <span className="inline-flex justify-end gap-1.5">
                    <Button size="sm" variant="secondary" onClick={() => setEditing(u)}>Edit</Button>
                    {self ? null : <Button size="sm" variant="secondary" aria-label={`Reset password for ${u.name}`} onClick={() => setResetting(u)}>Reset password</Button>}
                    {self ? <Tooltip content="You cannot deactivate your own account">{button}</Tooltip> : button}
                  </span>
                </Td>
              </tr>
            );
          })}
        </TBody>
      </Table>
      {result && result.data.length === 0 && <EmptyState title="No users found" hint="Try a different search." />}
      {result && <Pagination page={result.meta.page} totalPages={result.meta.totalPages} total={result.meta.total} pageSize={PAGE_SIZE} onChange={setPage} />}

      <CreateUserModal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        onCreated={(name) => { setShowCreate(false); setPage(1); load(); toast(`User created: ${name}`); }}
      />
      <EditUserModal
        user={editing}
        isSelf={editing?.id === me.id}
        onClose={() => setEditing(null)}
        onSaved={(name) => { setEditing(null); load(); toast(`Saved ${name}`); }}
      />
      <ResetPasswordModal
        user={resetting}
        onClose={() => setResetting(null)}
        onDone={(name) => { setResetting(null); toast(`Password reset for ${name}. They were signed out.`); }}
      />
      <ConfirmDialog
        open={!!target}
        danger={!!target?.isActive}
        busy={busy}
        title={target ? `${target.isActive ? "Deactivate" : "Activate"} ${target.name}?` : ""}
        message={target?.isActive ? `${target.name} will no longer be able to sign in. Their records stay assigned to them.` : `${target?.name} will be able to sign in again.`}
        confirmLabel={target?.isActive ? "Deactivate" : "Activate"}
        onConfirm={confirmToggle}
        onCancel={() => setTarget(null)}
      />
    </Page>
  );
}

function CreateUserModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (name: string) => void }) {
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api("/users", { method: "POST", body: form });
      const name = form.name;
      setForm({ name: "", email: "", password: "" });
      onCreated(name);
    } catch (err) {
      setError(errText(err)); // e.g. duplicate email (409) or short password (400)
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} title="New user" onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-2.5">
        <Input label="Name" required value={form.name} onChange={set("name")} />
        <Input label="Email" type="email" required value={form.email} onChange={set("email")} />
        <Input label="Temporary password" type="password" required minLength={8} autoComplete="new-password" hint="At least 8 characters. New users are created as sales reps." value={form.password} onChange={set("password")} />
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? "Creating..." : "Create user"}</Button>
        </div>
      </form>
    </Modal>
  );
}

const ROLE_OPTIONS = [{ value: "SALES_REP", label: "Sales rep" }, { value: "ADMIN", label: "Admin" }];

function EditUserModal({ user, isSelf, onClose, onSaved }: { user: User | null; isSelf: boolean; onClose: () => void; onSaved: (name: string) => void }) {
  return (
    <Modal open={!!user} title="Edit user" onClose={onClose}>
      {/* keyed so the form state always starts from the selected user */}
      {user && <EditUserForm key={user.id} user={user} isSelf={isSelf} onClose={onClose} onSaved={onSaved} />}
    </Modal>
  );
}

function EditUserForm({ user, isSelf, onClose, onSaved }: { user: User; isSelf: boolean; onClose: () => void; onSaved: (name: string) => void }) {
  const [name, setName] = useState(user.name);
  const [role, setRole] = useState<Role>(user.role);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      // Own role is never sent: the API refuses it and the select is disabled anyway
      await api(`/users/${user.id}`, { method: "PATCH", body: isSelf ? { name } : { name, role } });
      onSaved(name.trim());
    } catch (err) {
      setError(errText(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2.5">
      <p className="text-slate-500">{user.email}</p>
      <Input label="Name" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
      <Select
        label="Role"
        value={role}
        disabled={isSelf}
        onChange={(e) => setRole(e.target.value as Role)}
        options={ROLE_OPTIONS}
        hint={isSelf ? "You cannot change your own role." : "Changing the role does not move their leads, deals or tasks."}
      />
      {error && <Alert>{error}</Alert>}
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={saving || !name.trim()}>{saving ? "Saving..." : "Save"}</Button>
      </div>
    </form>
  );
}

function ResetPasswordModal({ user, onClose, onDone }: { user: User | null; onClose: () => void; onDone: (name: string) => void }) {
  return (
    <Modal open={!!user} title="Reset password" onClose={onClose}>
      {user && <ResetPasswordForm key={user.id} user={user} onClose={onClose} onDone={onDone} />}
    </Modal>
  );
}

function ResetPasswordForm({ user, onClose, onDone }: { user: User; onClose: () => void; onDone: (name: string) => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api(`/users/${user.id}/password`, { method: "PATCH", body: { password } });
      onDone(user.name);
    } catch (err) {
      setError(errText(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2.5">
      <p className="text-slate-500">Set a new password for {user.name} ({user.email}). Any session they have open is signed out.</p>
      <Input label="New password" type="password" required minLength={8} maxLength={72} autoComplete="new-password" hint="At least 8 characters. Tell them the new password yourself." value={password} onChange={(e) => setPassword(e.target.value)} />
      {error && <Alert>{error}</Alert>}
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? "Saving..." : "Reset password"}</Button>
      </div>
    </form>
  );
}
