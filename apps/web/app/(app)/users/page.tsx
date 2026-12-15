"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, ApiError } from "@/lib/api";
import type { Paginated, User } from "@/lib/types";
import { useCurrentUser } from "@/components/AppShell";
import { Badge, Button, Input, Modal, Pagination, Table, TBody, Td, Th, THead } from "@/components/ui";
import { faCircleCheck, faCircleMinus, faUser, faUserCheck, faUserPlus, faUserShield, faUserSlash, faXmark } from "@fortawesome/free-solid-svg-icons";

const errText = (e: unknown) => (e instanceof ApiError ? e.messages.join(" ") : "Something went wrong");

export default function UsersPage() {
  const me = useCurrentUser();
  const [result, setResult] = useState<Paginated<User> | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const load = useCallback(() => {
    api<Paginated<User>>("/users", { query: { search, page, pageSize: 10 } })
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
    return <p className="text-sm text-slate-600">Only administrators can manage users.</p>;
  }

  async function toggle(u: User) {
    try {
      await api(`/users/${u.id}/status`, { method: "PATCH", body: { isActive: !u.isActive } });
      load();
    } catch (e) {
      setError(errText(e));
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-slate-900">Users</h1>
        <Button onClick={() => setShowCreate(true)} icon={faUserPlus}>New user</Button>
      </div>
      <div className="max-w-xs">
        <Input placeholder="Search name or email" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
      </div>
      {error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <Table>
        <THead>
          <tr><Th>Name</Th><Th>Email</Th><Th>Role</Th><Th>Status</Th><Th /></tr>
        </THead>
        <TBody>
          {result?.data.map((u) => (
            <tr key={u.id}>
              <Td className="font-medium text-slate-900">{u.name}</Td>
              <Td>{u.email}</Td>
              <Td><Badge tone={u.role === "ADMIN" ? "purple" : "blue"} icon={u.role === "ADMIN" ? faUserShield : faUser}>{u.role === "ADMIN" ? "Admin" : "Sales rep"}</Badge></Td>
              <Td><Badge tone={u.isActive ? "green" : "gray"} icon={u.isActive ? faCircleCheck : faCircleMinus}>{u.isActive ? "Active" : "Inactive"}</Badge></Td>
              <Td className="text-right">
                <Button
                  size="sm"
                  variant={u.isActive ? "danger" : "secondary"}
                  icon={u.isActive ? faUserSlash : faUserCheck}
                  disabled={u.id === me.id} // API also blocks self-deactivation
                  onClick={() => toggle(u)}
                >
                  {u.isActive ? "Deactivate" : "Activate"}
                </Button>
              </Td>
            </tr>
          ))}
          {result && result.data.length === 0 && (
            <tr><Td className="text-center text-slate-500">No users found.</Td></tr>
          )}
        </TBody>
      </Table>
      {result && <Pagination page={result.meta.page} totalPages={result.meta.totalPages} total={result.meta.total} onChange={setPage} />}

      <CreateUserModal open={showCreate} onClose={() => setShowCreate(false)} onCreated={() => { setShowCreate(false); setPage(1); load(); }} />
    </div>
  );
}

function CreateUserModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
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
      setForm({ name: "", email: "", password: "" });
      onCreated();
    } catch (err) {
      setError(errText(err)); // e.g. duplicate email (409) or short password (400)
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} title="New sales user" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Input label="Name" required value={form.name} onChange={set("name")} />
        <Input label="Email" type="email" required value={form.email} onChange={set("email")} />
        <Input label="Password (min 8 characters)" type="password" required minLength={8} autoComplete="new-password" value={form.password} onChange={set("password")} />
        {error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} icon={faXmark}>Cancel</Button>
          <Button type="submit" disabled={saving} icon={faUserPlus}>{saving ? "Creating..." : "Create user"}</Button>
        </div>
      </form>
    </Modal>
  );
}
