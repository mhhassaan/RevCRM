"use client";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { CompanyForm } from "@/components/crm/CompanyForm";
import { Alert, Button, EmptyState, Input, Loading, Modal, Pagination, Table, TBody, Td, Th, THead } from "@/components/ui";
import { useApi, useUrlState } from "@/lib/hooks";
import { ExportCsvButton } from "@/components/crm/ExportCsvButton";
import type { Company, Paginated } from "@/lib/types";
import { faBuilding, faPlus } from "@fortawesome/free-solid-svg-icons";

export default function CompaniesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <CompaniesList />
    </Suspense>
  );
}

function CompaniesList() {
  const url = useUrlState();
  const [showCreate, setShowCreate] = useState(false);
  const [searchText, setSearchText] = useState(url.get("search"));
  useEffect(() => {
    if (searchText === url.get("search")) return;
    const t = setTimeout(() => url.set({ search: searchText, page: "" }), 300);
    return () => clearTimeout(t);
  });

  const page = Number(url.get("page")) || 1;
  const companies = useApi<Paginated<Company>>("/companies", {
    search: url.get("search"),
    includeArchived: url.get("archived") === "1" ? true : undefined,
    sortBy: "name", page, pageSize: 15,
  });
  const exportQuery = {
    search: url.get("search"),
    includeArchived: url.get("archived") === "1" ? true : undefined,
    sortBy: "name",
  };
  const rows = companies.data?.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <h1 className="text-2xl font-semibold text-slate-900">Companies</h1>
        <div className="flex flex-wrap items-start justify-end gap-2">
          <ExportCsvButton path="/companies/export" query={exportQuery} />
          <Button onClick={() => setShowCreate(true)} icon={faPlus}>New company</Button>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-64"><Input placeholder="Search by name" value={searchText} onChange={(e) => setSearchText(e.target.value)} /></div>
        <label className="flex items-center gap-2 pb-2 text-sm text-slate-700">
          <input type="checkbox" checked={url.get("archived") === "1"} onChange={(e) => url.set({ archived: e.target.checked ? "1" : "", page: "" })} />
          Show archived
        </label>
      </div>

      {companies.error && <Alert>{companies.error}</Alert>}
      {companies.loading && !companies.data && <Loading />}
      {companies.data && rows.length === 0 && (
        <EmptyState
          icon={faBuilding}
          title={url.get("search") ? "No companies match your search" : "No companies yet"}
          hint={url.get("search") ? "Try a different name." : "Add the first company to the shared directory."}
          action={!url.get("search") && <Button onClick={() => setShowCreate(true)} icon={faPlus}>New company</Button>}
        />
      )}
      {rows.length > 0 && (
        <div className={companies.loading ? "opacity-60" : ""}>
          <Table>
            <THead><tr><Th>Name</Th><Th>Industry</Th><Th>Website</Th><Th>Contacts</Th></tr></THead>
            <TBody>
              {rows.map((c) => (
                <tr key={c.id} className={c.archivedAt ? "bg-slate-50 text-slate-400" : ""}>
                  <Td>
                    <Link href={`/companies/${c.id}`} className="font-medium text-indigo-600 hover:underline">{c.name}</Link>
                    {c.archivedAt && <span className="ml-2 text-xs text-slate-500">(archived)</span>}
                  </Td>
                  <Td>{c.industry ?? "-"}</Td>
                  <Td>{c.website ?? "-"}</Td>
                  <Td>{c._count?.contacts ?? 0}</Td>
                </tr>
              ))}
            </TBody>
          </Table>
          <Pagination page={companies.data!.meta.page} totalPages={companies.data!.meta.totalPages} total={companies.data!.meta.total} onChange={(p) => url.set({ page: p === 1 ? "" : String(p) })} />
        </div>
      )}
      <Modal open={showCreate} title="New company" onClose={() => setShowCreate(false)}>
        <CompanyForm onCancel={() => setShowCreate(false)} onSaved={() => { setShowCreate(false); companies.reload(); }} />
      </Modal>
    </div>
  );
}
