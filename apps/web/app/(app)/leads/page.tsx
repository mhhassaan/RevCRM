"use client";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useCurrentUser } from "@/components/AppShell";
import { ExportCsvButton } from "@/components/crm/ExportCsvButton";
import { PriorityBadge, StatusBadge } from "@/components/crm/badges";
import { LeadForm } from "@/components/crm/LeadForm";
import { Alert, Button, EmptyState, Input, Loading, Modal, Pagination, Select, Table, TBody, Td, Th, THead } from "@/components/ui";
import { formatDate, PRIORITY_LABEL, SOURCE_LABEL, STATUS_LABEL, toOptions } from "@/lib/format";
import { useApi, useUrlState } from "@/lib/hooks";
import type { Lead, Paginated, UserOption } from "@/lib/types";
import { faBullseye, faPlus, faXmark } from "@fortawesome/free-solid-svg-icons";

// useSearchParams needs a Suspense boundary in the App Router
export default function LeadsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <LeadsList />
    </Suspense>
  );
}

const withAll = (label: string, labels: Record<string, string>) => [{ value: "", label }, ...toOptions(labels)];

function LeadsList() {
  const me = useCurrentUser();
  const isAdmin = me.role === "ADMIN";
  const url = useUrlState(); // all list state lives in the URL
  const [showCreate, setShowCreate] = useState(false);

  // The search box keeps its own text and writes to the URL after the user stops typing
  const [searchText, setSearchText] = useState(url.get("search"));
  useEffect(() => {
    if (searchText === url.get("search")) return;
    const t = setTimeout(() => url.set({ search: searchText, page: "" }), 300);
    return () => clearTimeout(t);
  });

  const sortBy = url.get("sortBy") || "createdAt";
  const sortOrder = url.get("sortOrder") || "desc";
  const page = Number(url.get("page")) || 1;

  const leads = useApi<Paginated<Lead>>("/leads", {
    search: url.get("search"),
    status: url.get("status"),
    source: url.get("source"),
    priority: url.get("priority"),
    ownerId: isAdmin ? url.get("ownerId") : undefined,
    includeArchived: url.get("archived") === "1" ? true : undefined,
    sortBy, sortOrder, page, pageSize: 15,
  });
  const users = useApi<UserOption[]>(isAdmin ? "/users/options" : null);
  // The export uses the list's filters and sort (no paging)
  const exportQuery = {
    search: url.get("search"), status: url.get("status"), source: url.get("source"), priority: url.get("priority"),
    ownerId: isAdmin ? url.get("ownerId") : undefined,
    includeArchived: url.get("archived") === "1" ? true : undefined,
    sortBy, sortOrder,
  };

  const filter = (key: string) => (e: { target: { value: string } }) => url.set({ [key]: e.target.value, page: "" });

  /** Click a header: sort by it, click again to flip the direction. */
  const sortHeader = (field: string, label: string) => {
    const active = sortBy === field;
    return (
      <button
        className="inline-flex items-center gap-1 font-semibold uppercase"
        onClick={() => url.set({ sortBy: field, sortOrder: active && sortOrder === "asc" ? "desc" : "asc", page: "" })}
      >
        {label} {active && (sortOrder === "asc" ? "↑" : "↓")}
      </button>
    );
  };

  const hasFilters = ["search", "status", "source", "priority", "ownerId", "archived"].some((k) => url.get(k));
  const rows = leads.data?.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <h1 className="text-2xl font-semibold text-slate-900">Leads</h1>
        <div className="flex flex-wrap items-start justify-end gap-2">
          <ExportCsvButton path="/leads/export" query={exportQuery} />
          <Button onClick={() => setShowCreate(true)} icon={faPlus}>New lead</Button>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="w-60">
          <Input placeholder="Search name or email" value={searchText} onChange={(e) => setSearchText(e.target.value)} />
        </div>
        <div className="w-40"><Select aria-label="Status" value={url.get("status")} onChange={filter("status")} options={withAll("All statuses", STATUS_LABEL)} /></div>
        <div className="w-40"><Select aria-label="Source" value={url.get("source")} onChange={filter("source")} options={withAll("All sources", SOURCE_LABEL)} /></div>
        <div className="w-40"><Select aria-label="Priority" value={url.get("priority")} onChange={filter("priority")} options={withAll("All priorities", PRIORITY_LABEL)} /></div>
        {isAdmin && (
          <div className="w-44">
            <Select
              aria-label="Owner"
              value={url.get("ownerId")}
              onChange={filter("ownerId")}
              options={[{ value: "", label: "All owners" }, ...(users.data ?? []).map((u) => ({ value: u.id, label: u.name }))]}
            />
          </div>
        )}
        <label className="flex items-center gap-2 pb-2 text-sm text-slate-700">
          <input type="checkbox" checked={url.get("archived") === "1"} onChange={(e) => url.set({ archived: e.target.checked ? "1" : "", page: "" })} />
          Show archived
        </label>
        {hasFilters && (
          <Button variant="ghost" size="sm" icon={faXmark} onClick={() => { setSearchText(""); url.set({ search: "", status: "", source: "", priority: "", ownerId: "", archived: "", page: "" }); }}>
            Clear filters
          </Button>
        )}
      </div>

      {leads.error && <Alert>{leads.error}</Alert>}
      {leads.loading && !leads.data && <Loading />}

      {leads.data && rows.length === 0 && (
        <EmptyState
          icon={faBullseye}
          title={hasFilters ? "No leads match your filters" : "No leads yet"}
          hint={hasFilters ? "Try clearing a filter or searching for something else." : "Create your first lead to get started."}
          action={!hasFilters && <Button onClick={() => setShowCreate(true)} icon={faPlus}>New lead</Button>}
        />
      )}

      {rows.length > 0 && (
        <div className={leads.loading ? "opacity-60 transition-opacity" : ""}>
          <Table>
            <THead>
              <tr>
                <Th>{sortHeader("name", "Name")}</Th>
                <Th>Company</Th>
                <Th>{sortHeader("status", "Status")}</Th>
                <Th>{sortHeader("priority", "Priority")}</Th>
                <Th>Source</Th>
                <Th>Owner</Th>
                <Th>{sortHeader("createdAt", "Created")}</Th>
              </tr>
            </THead>
            <TBody>
              {rows.map((l) => (
                <tr key={l.id} className={l.archivedAt ? "bg-slate-50 text-slate-400" : ""}>
                  <Td>
                    <Link href={`/leads/${l.id}`} className="font-medium text-indigo-600 hover:underline">{l.name}</Link>
                    {l.archivedAt && <span className="ml-2 text-xs text-slate-500">(archived)</span>}
                    {l.email && <div className="text-xs text-slate-500">{l.email}</div>}
                  </Td>
                  <Td>{l.company?.name ?? l.companyName ?? "-"}</Td>
                  <Td><StatusBadge status={l.status} /></Td>
                  <Td><PriorityBadge priority={l.priority} /></Td>
                  <Td>{SOURCE_LABEL[l.source]}</Td>
                  <Td>{l.owner?.name ?? <span className="text-slate-400">Unassigned</span>}</Td>
                  <Td>{formatDate(l.createdAt)}</Td>
                </tr>
              ))}
            </TBody>
          </Table>
          <Pagination page={leads.data!.meta.page} totalPages={leads.data!.meta.totalPages} total={leads.data!.meta.total} onChange={(p) => url.set({ page: p === 1 ? "" : String(p) })} />
        </div>
      )}

      <Modal open={showCreate} title="New lead" widthClass="max-w-2xl" onClose={() => setShowCreate(false)}>
        <LeadForm
          onCancel={() => setShowCreate(false)}
          onSaved={() => { setShowCreate(false); leads.reload(); }}
        />
      </Modal>
    </div>
  );
}
