"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useCurrentUser } from "@/components/AppShell";
import { DealFormModal } from "@/components/crm/DealFormModal";
import { StageBadge } from "@/components/crm/badges";
import { Alert, Button, EmptyState, Input, Loading, Pagination, Select, Table, TBody, Td, Th, THead } from "@/components/ui";
import { formatDate, formatMoney, STAGE_LABEL, toOptions } from "@/lib/format";
import { useApi, useUrlState } from "@/lib/hooks";
import type { Deal, Paginated, UserOption } from "@/lib/types";
import { faHandshake, faPlus, faXmark } from "@fortawesome/free-solid-svg-icons";

// useSearchParams needs a Suspense boundary in the App Router
export default function DealsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <DealsList />
    </Suspense>
  );
}

function DealsList() {
  const me = useCurrentUser();
  const isAdmin = me.role === "ADMIN";
  const router = useRouter();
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

  const deals = useApi<Paginated<Deal>>("/deals", {
    search: url.get("search"),
    stage: url.get("stage"),
    ownerId: isAdmin ? url.get("ownerId") : undefined,
    includeArchived: url.get("archived") === "1" ? true : undefined,
    sortBy, sortOrder, page, pageSize: 15,
  });
  const users = useApi<UserOption[]>(isAdmin ? "/users/options" : null);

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

  const hasFilters = ["search", "stage", "ownerId", "archived"].some((k) => url.get(k));
  const rows = deals.data?.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-slate-900">Deals</h1>
        <Button onClick={() => setShowCreate(true)} icon={faPlus}>New deal</Button>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="w-60">
          <Input placeholder="Search title" value={searchText} onChange={(e) => setSearchText(e.target.value)} />
        </div>
        <div className="w-44"><Select aria-label="Stage" value={url.get("stage")} onChange={filter("stage")} options={[{ value: "", label: "All stages" }, ...toOptions(STAGE_LABEL)]} /></div>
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
          <Button variant="ghost" size="sm" icon={faXmark} onClick={() => { setSearchText(""); url.set({ search: "", stage: "", ownerId: "", archived: "", page: "" }); }}>
            Clear filters
          </Button>
        )}
      </div>

      {deals.error && <Alert>{deals.error}</Alert>}
      {deals.loading && !deals.data && <Loading />}

      {deals.data && rows.length === 0 && (
        <EmptyState
          icon={faHandshake}
          title={hasFilters ? "No deals match your filters" : "No deals yet"}
          hint={hasFilters ? "Try clearing a filter or searching for something else." : "Create a deal from a lead, or start one here."}
          action={!hasFilters && <Button onClick={() => setShowCreate(true)} icon={faPlus}>New deal</Button>}
        />
      )}

      {rows.length > 0 && (
        <div className={deals.loading ? "opacity-60 transition-opacity" : ""}>
          <Table>
            <THead>
              <tr>
                <Th>{sortHeader("title", "Title")}</Th>
                <Th>Lead</Th>
                <Th>Company</Th>
                <Th>{sortHeader("stage", "Stage")}</Th>
                <Th>{sortHeader("value", "Value")}</Th>
                <Th>{sortHeader("expectedCloseDate", "Expected close")}</Th>
                <Th>Owner</Th>
              </tr>
            </THead>
            <TBody>
              {rows.map((d) => (
                <tr key={d.id} className={d.archivedAt ? "bg-slate-50 text-slate-400" : ""}>
                  <Td>
                    <Link href={`/deals/${d.id}`} className="font-medium text-indigo-600 hover:underline">{d.title}</Link>
                    {d.archivedAt && <span className="ml-2 text-xs text-slate-500">(archived)</span>}
                  </Td>
                  <Td><Link href={`/leads/${d.lead.id}`} className="hover:underline">{d.lead.name}</Link></Td>
                  <Td>{d.company?.name ?? "-"}</Td>
                  <Td><StageBadge stage={d.stage} /></Td>
                  <Td>{formatMoney(d.value)}</Td>
                  <Td>{d.expectedCloseDate ? formatDate(d.expectedCloseDate) : "-"}</Td>
                  <Td>{d.owner.name}</Td>
                </tr>
              ))}
            </TBody>
          </Table>
          <Pagination page={deals.data!.meta.page} totalPages={deals.data!.meta.totalPages} total={deals.data!.meta.total} onChange={(p) => url.set({ page: p === 1 ? "" : String(p) })} />
        </div>
      )}

      <DealFormModal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        onSaved={(d) => { setShowCreate(false); router.push(`/deals/${d.id}`); }}
      />
    </div>
  );
}
