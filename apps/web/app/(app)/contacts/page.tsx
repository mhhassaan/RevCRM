"use client";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { ContactForm } from "@/components/crm/ContactForm";
import { Alert, Button, EmptyState, Input, Loading, Modal, Pagination, Table, TBody, Td, Th, THead } from "@/components/ui";
import { useApi, useUrlState } from "@/lib/hooks";
import { ExportCsvButton } from "@/components/crm/ExportCsvButton";
import type { Contact, Paginated } from "@/lib/types";
import { faAddressBook, faPlus } from "@fortawesome/free-solid-svg-icons";

export default function ContactsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <ContactsList />
    </Suspense>
  );
}

function ContactsList() {
  const url = useUrlState();
  const [showCreate, setShowCreate] = useState(false);
  const [searchText, setSearchText] = useState(url.get("search"));
  useEffect(() => {
    if (searchText === url.get("search")) return;
    const t = setTimeout(() => url.set({ search: searchText, page: "" }), 300);
    return () => clearTimeout(t);
  });

  const page = Number(url.get("page")) || 1;
  const contacts = useApi<Paginated<Contact>>("/contacts", {
    search: url.get("search"),
    companyId: url.get("companyId"),
    includeArchived: url.get("archived") === "1" ? true : undefined,
    page, pageSize: 15,
  });
  const exportQuery = {
    search: url.get("search"),
    companyId: url.get("companyId"),
    includeArchived: url.get("archived") === "1" ? true : undefined,
  };
  const rows = contacts.data?.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <h1 className="text-2xl font-semibold text-slate-900">Contacts</h1>
        <div className="flex flex-wrap items-start justify-end gap-2">
          <ExportCsvButton path="/contacts/export" query={exportQuery} />
          <Button onClick={() => setShowCreate(true)} icon={faPlus}>New contact</Button>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-64"><Input placeholder="Search name or email" value={searchText} onChange={(e) => setSearchText(e.target.value)} /></div>
        <label className="flex items-center gap-2 pb-2 text-sm text-slate-700">
          <input type="checkbox" checked={url.get("archived") === "1"} onChange={(e) => url.set({ archived: e.target.checked ? "1" : "", page: "" })} />
          Show archived
        </label>
      </div>

      {contacts.error && <Alert>{contacts.error}</Alert>}
      {contacts.loading && !contacts.data && <Loading />}
      {contacts.data && rows.length === 0 && (
        <EmptyState
          icon={faAddressBook}
          title={url.get("search") ? "No contacts match your search" : "No contacts yet"}
          hint={url.get("search") ? "Try a different name or email." : "Add the first contact to the shared directory."}
          action={!url.get("search") && <Button onClick={() => setShowCreate(true)} icon={faPlus}>New contact</Button>}
        />
      )}
      {rows.length > 0 && (
        <div className={contacts.loading ? "opacity-60" : ""}>
          <Table>
            <THead><tr><Th>Name</Th><Th>Email</Th><Th>Phone</Th><Th>Job title</Th><Th>Company</Th></tr></THead>
            <TBody>
              {rows.map((c) => (
                <tr key={c.id} className={c.archivedAt ? "bg-slate-50 text-slate-400" : ""}>
                  <Td>
                    <Link href={`/contacts/${c.id}`} className="font-medium text-indigo-600 hover:underline">{c.firstName} {c.lastName}</Link>
                    {c.archivedAt && <span className="ml-2 text-xs text-slate-500">(archived)</span>}
                  </Td>
                  <Td>{c.email ?? "-"}</Td>
                  <Td>{c.phone ?? "-"}</Td>
                  <Td>{c.jobTitle ?? "-"}</Td>
                  <Td>{c.company ? <Link href={`/companies/${c.company.id}`} className="text-indigo-600 hover:underline">{c.company.name}</Link> : "-"}</Td>
                </tr>
              ))}
            </TBody>
          </Table>
          <Pagination page={contacts.data!.meta.page} totalPages={contacts.data!.meta.totalPages} total={contacts.data!.meta.total} onChange={(p) => url.set({ page: p === 1 ? "" : String(p) })} />
        </div>
      )}
      <Modal open={showCreate} title="New contact" widthClass="max-w-xl" onClose={() => setShowCreate(false)}>
        <ContactForm onCancel={() => setShowCreate(false)} onSaved={() => { setShowCreate(false); contacts.reload(); }} />
      </Modal>
    </div>
  );
}
