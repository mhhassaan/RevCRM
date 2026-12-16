"use client";
import { useRouter, useSelectedLayoutSegment } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { useCurrentUser } from "@/components/AppShell";
import { PageHeader } from "@/components/PageHeader";
import { DealFormModal } from "@/components/crm/DealFormModal";
import { DealsBoard } from "@/components/crm/DealsBoard";
import { ExportCsvButton } from "@/components/crm/ExportCsvButton";
import { SearchField } from "@/components/crm/SearchField";
import { notifyDealsChanged, useOnDealsChanged } from "@/components/crm/dealsEvents";
import { useListKeys } from "@/components/crm/useListKeys";
import { Alert, Button, Dot, EmptyState, Icon, Pagination, Segmented, Select, SkeletonRows, Table, TBody, Td, Th, THead, Tr, useToast } from "@/components/ui";
import { dateOnly, formatDay, formatMoney, STAGE_COLOR, STAGE_LABEL, toOptions } from "@/lib/format";
import { isClosedStage, isCloseOverdue } from "@/lib/board";
import { useApi, useOnNewParam, useUrlState } from "@/lib/hooks";
import type { Deal, Paginated, UserOption } from "@/lib/types";
import { faChevronDown, faPlus } from "@fortawesome/free-solid-svg-icons";

const VIEW_KEY = "revcrm-deals-view";
const PAGE_SIZE = 15;

// useSearchParams needs a Suspense boundary in the App Router
export default function DealsLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={null}>
      <DealsShell>{children}</DealsShell>
    </Suspense>
  );
}

function DealsShell({ children }: { children: ReactNode }) {
  const me = useCurrentUser();
  const isAdmin = me.role === "ADMIN";
  const router = useRouter();
  const toast = useToast();
  const url = useUrlState(); // all list state lives in the URL
  const selectedId = useSelectedLayoutSegment();
  const [showCreate, setShowCreate] = useState(false);
  useOnNewParam(() => setShowCreate(true));

  // View: ?view=board|table wins; otherwise the last choice from localStorage (read after mount, so no hydration mismatch)
  // (The shell renders its content only after the user loaded on the client, so reading localStorage here is safe.)
  const [stored] = useState<string>(() => {
    try { return localStorage.getItem(VIEW_KEY) ?? "table"; } catch { return "table"; }
  });
  useEffect(() => {
    if (!url.get("view") && stored === "board") url.set({ view: "board" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once on mount
  }, []);
  const viewParam = url.get("view");
  const view: "table" | "board" = viewParam === "board" || viewParam === "table" ? viewParam : stored === "board" ? "board" : "table";
  const board = view === "board";
  function setView(v: "table" | "board") {
    try { localStorage.setItem(VIEW_KEY, v); } catch { /* storage blocked */ }
    url.set({ view: v, page: "" });
  }

  const sortBy = url.get("sortBy") === "value" ? "value" : "expectedCloseDate";
  const sortOrder = url.get("sortOrder") || (sortBy === "value" ? "desc" : "asc");
  const page = Number(url.get("page")) || 1;
  const filters = {
    search: url.get("search"),
    stage: board ? undefined : url.get("stage"),
    ownerId: isAdmin ? url.get("ownerId") : undefined,
    includeArchived: !board && url.get("archived") === "1" ? true : undefined,
  };

  const deals = useApi<Paginated<Deal>>(view === "table" ? "/deals" : null, { ...filters, sortBy, sortOrder, page, pageSize: PAGE_SIZE });
  useOnDealsChanged(deals.reload);
  const users = useApi<UserOption[]>(isAdmin ? "/users/options" : null);

  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  useListKeys(listRef, searchRef);

  const hrefFor = (id: string) => `/deals/${id}${url.key ? `?${url.key}` : ""}`;
  const open = (id: string) => router.push(hrefFor(id), { scroll: false });
  const filter = (key: string) => (e: { target: { value: string } }) => url.set({ [key]: e.target.value, page: "" });
  const hasFilters = (board ? ["search", "ownerId"] : ["search", "stage", "ownerId", "archived"]).some((k) => url.get(k));
  const clear = () => url.set({ search: "", stage: "", ownerId: "", archived: "", page: "" });

  function sortBy_(field: "expectedCloseDate" | "value") {
    const active = sortBy === field;
    url.set({ sortBy: field, sortOrder: active ? (sortOrder === "asc" ? "desc" : "asc") : field === "value" ? "desc" : "asc", page: "" });
  }
  const sortLabel = (field: "expectedCloseDate" | "value", label: string) => (
    <>
      {label}
      {sortBy === field && <Icon icon={faChevronDown} className={`text-[9px] ${sortOrder === "asc" ? "rotate-180" : ""}`} />}
    </>
  );

  const rows = deals.data?.data ?? [];
  const exportQuery = { ...filters, sortBy, sortOrder };

  return (
    <div className="flex h-full min-w-0">
      <PageHeader
        title="Deals"
        actions={<Button icon={faPlus} onClick={() => setShowCreate(true)}>New deal</Button>}
      />
      {/* List area: hidden below 1100px while a deal is open (the detail takes the whole width) */}
      <div className={`flex min-w-0 flex-1 flex-col ${selectedId ? "max-[1099px]:hidden" : ""}`}>
        <div className="flex flex-wrap items-center gap-2 px-4 pt-3">
          <Segmented
            size="lg"
            aria-label="View"
            value={view}
            onChange={setView}
            options={[{ value: "table", label: "Table" }, { value: "board", label: "Board" }]}
          />
          <SearchField
            value={url.get("search")}
            onSearch={(v) => url.set({ search: v, page: "" })}
            placeholder="Search deal title"
            label="Search deals"
            inputRef={searchRef}
            className="w-60"
          />
          {!board && (
            <div className="w-40">
              <Select aria-label="Stage" value={url.get("stage")} onChange={filter("stage")} options={[{ value: "", label: "All stages" }, ...toOptions(STAGE_LABEL)]} />
            </div>
          )}
          {isAdmin && (
            <div className="w-40">
              <Select aria-label="Owner" value={url.get("ownerId")} onChange={filter("ownerId")} options={[{ value: "", label: "All owners" }, ...(users.data ?? []).map((u) => ({ value: u.id, label: u.name }))]} />
            </div>
          )}
          {hasFilters && <Button variant="ghost" size="sm" onClick={clear}>Clear filters</Button>}
        </div>
        {!board && (
          <div className="flex flex-wrap items-center gap-2 px-4 pt-2">
            <Segmented
              aria-label="Sort"
              value={sortBy}
              onChange={sortBy_}
              options={[{ value: "expectedCloseDate", label: sortLabel("expectedCloseDate", "Close date") }, { value: "value", label: sortLabel("value", "Value") }]}
            />
            <label className="flex items-center gap-1.5 text-slate-600">
              <input type="checkbox" className="accent-indigo-600" checked={url.get("archived") === "1"} onChange={(e) => url.set({ archived: e.target.checked ? "1" : "", page: "" })} />
              Show archived
            </label>
            <span className="flex-1" />
            <ExportCsvButton path="/deals/export" query={exportQuery} />
          </div>
        )}

        {view === "board" ? (
          <DealsBoard search={url.get("search")} ownerId={isAdmin ? url.get("ownerId") || undefined : undefined} selectedId={selectedId ?? undefined} onOpen={open} />
        ) : (
          <div className="flex min-h-0 flex-1 flex-col px-4 pt-3">
            {deals.error && <Alert>{deals.error}</Alert>}
            <div ref={listRef} className={`min-h-0 flex-1 overflow-auto pb-2 ${deals.loading && deals.data ? "opacity-60" : ""}`}>
              {!deals.data && deals.loading ? (
                <SkeletonRows rows={8} />
              ) : deals.data && rows.length === 0 ? (
                <EmptyState
                  title={hasFilters ? "No deals match these filters" : "No deals yet"}
                  hint={hasFilters ? undefined : "Create a deal from a lead, or start one here."}
                  action={hasFilters ? <Button variant="secondary" onClick={clear}>Clear filters</Button> : <Button icon={faPlus} onClick={() => setShowCreate(true)}>New deal</Button>}
                />
              ) : (
                <Table>
                  <THead>
                    <tr>
                      <Th>Deal</Th>
                      <Th className={selectedId ? "hidden" : "max-[1299px]:hidden"}>Company</Th>
                      <Th>Stage</Th>
                      <Th className="text-right">Value</Th>
                      <Th>Expected close</Th>
                      <Th className="max-[1199px]:hidden">Owner</Th>
                    </tr>
                  </THead>
                  <TBody>
                    {rows.map((d) => {
                      const closed = isClosedStage(d.stage);
                      const overdue = isCloseOverdue(d.stage, d.expectedCloseDate);
                      return (
                        <Tr
                          key={d.id}
                          data-row
                          tabIndex={0}
                          selected={d.id === selectedId}
                          onClick={() => open(d.id)}
                          onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) { e.preventDefault(); open(d.id); } }}
                          className={`outline-none focus-visible:bg-indigo-50 focus-visible:shadow-[inset_0_0_0_2px_#4f46e5] ${d.archivedAt ? "text-slate-400" : ""}`}
                        >
                          <Td className="max-w-70 truncate font-medium text-slate-900">
                            {d.title}
                            {d.archivedAt && <span className="ml-2 text-xs font-normal text-slate-500">Archived</span>}
                          </Td>
                          <Td className={`max-w-44 truncate text-slate-500 ${selectedId ? "hidden" : "max-[1299px]:hidden"}`}>{d.company?.name ?? ""}</Td>
                          <Td className="whitespace-nowrap">
                            <span className="inline-flex items-center gap-[7px]"><Dot color={STAGE_COLOR[d.stage]} />{STAGE_LABEL[d.stage]}</span>
                          </Td>
                          <Td className="whitespace-nowrap text-right">{formatMoney(d.value)}</Td>
                          <Td className={`whitespace-nowrap ${overdue ? "text-warn" : "text-slate-500"}`}>
                            {closed ? (d.closedAt ? `Closed ${formatDay(d.closedAt)}` : "Closed") : d.expectedCloseDate ? formatDay(dateOnly(d.expectedCloseDate)) : ""}
                          </Td>
                          <Td className="whitespace-nowrap max-[1199px]:hidden">{d.owner.name}</Td>
                        </Tr>
                      );
                    })}
                  </TBody>
                </Table>
              )}
            </div>
            {deals.data && rows.length > 0 && (
              <Pagination
                page={deals.data.meta.page}
                totalPages={deals.data.meta.totalPages}
                total={deals.data.meta.total}
                pageSize={PAGE_SIZE}
                onChange={(p) => url.set({ page: p === 1 ? "" : String(p) })}
              />
            )}
          </div>
        )}
      </div>

      {selectedId && (
        <aside aria-label="Deal detail" className="min-w-0 overflow-auto border-l border-slate-200 bg-white min-[1100px]:w-[440px] min-[1100px]:shrink-0 max-[1099px]:flex-1">
          {children}
        </aside>
      )}

      <DealFormModal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        onSaved={(d) => {
          setShowCreate(false);
          toast(`Deal created: ${d.title}`);
          notifyDealsChanged();
          router.push(`/deals/${d.id}${url.key ? `?${url.key}` : ""}`);
        }}
      />
    </div>
  );
}
