"use client";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useCurrentUser } from "@/components/AppShell";
import { ImportCsvButton } from "@/components/crm/ImportCsvButton";
import { ExportCsvButton } from "@/components/crm/ExportCsvButton";
import { LeadForm } from "@/components/crm/LeadForm";
import { PageHeader } from "@/components/PageHeader";
import { Alert, Button, Dot, Icon, Kbd, Modal, Pagination, Popover, Segmented, Select, SkeletonRows, useToast } from "@/components/ui";
import { BAND_COLOR, BAND_LABEL, FOLLOW_UP_LABEL, formatFollowUp, PRIORITY_LABEL, SOURCE_LABEL, STATUS_COLOR, STATUS_LABEL, toOptions } from "@/lib/format";
import { useApi, useOnNewParam, useUrlState } from "@/lib/hooks";
import { notifyLeadsChanged, onLeadsChanged } from "@/lib/leads";
import type { LeadListItem, Paginated, UserOption } from "@/lib/types";
import { faChevronDown, faFilter, faMagnifyingGlass, faPlus, faXmark } from "@fortawesome/free-solid-svg-icons";

const PAGE_SIZE = 15;
const LIST_PARAMS = ["search", "status", "source", "priority", "followUp", "ownerId", "archived", "sortBy", "sortOrder", "page"];

export default function LeadsLayout({ children }: { children: ReactNode }) {
  // useSearchParams needs a Suspense boundary in the App Router
  return (
    <Suspense fallback={null}>
      <LeadsShell>{children}</LeadsShell>
    </Suspense>
  );
}

const withAny = (label: string, labels: Record<string, string>) => [{ value: "", label }, ...toOptions(labels)];
const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.matches("input, textarea, select") || t.isContentEditable || !!t.closest('[role="dialog"], [role="menu"]'));

function LeadsShell({ children }: { children: ReactNode }) {
  const me = useCurrentUser();
  const isAdmin = me.role === "ADMIN";
  const toast = useToast();
  const router = useRouter();
  const sp = useSearchParams();
  const { id: selectedId } = useParams<{ id?: string }>();
  const url = useUrlState();
  const [showCreate, setShowCreate] = useState(false);
  useOnNewParam(() => setShowCreate(true));

  // The search box keeps its own text and writes to the URL after the user stops typing
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [searchText, setSearchText] = useState(url.get("search"));
  useEffect(() => {
    if (searchText === url.get("search")) return;
    const t = setTimeout(() => url.set({ search: searchText, page: "" }), 250);
    return () => clearTimeout(t);
  });

  const sortBy = url.get("sortBy") === "createdAt" ? "createdAt" : "updatedAt";
  const sortOrder = url.get("sortOrder") === "asc" ? "asc" : "desc";
  const page = Number(url.get("page")) || 1;
  const status = url.get("status");
  const archived = url.get("archived") === "1";

  const leads = useApi<Paginated<LeadListItem>>("/leads", {
    search: url.get("search"),
    status,
    source: url.get("source"),
    priority: url.get("priority"),
    followUp: url.get("followUp"),
    ownerId: isAdmin ? url.get("ownerId") : undefined,
    includeArchived: archived ? true : undefined,
    sortBy, sortOrder, page, pageSize: PAGE_SIZE,
  });
  const users = useApi<UserOption[]>(isAdmin ? "/users/options" : null);
  useEffect(() => onLeadsChanged(leads.reload), [leads.reload]);

  // The export follows the list's filters and sort (no paging)
  const exportQuery = {
    search: url.get("search"), status, source: url.get("source"), priority: url.get("priority"), followUp: url.get("followUp"),
    ownerId: isAdmin ? url.get("ownerId") : undefined,
    includeArchived: archived ? true : undefined,
    sortBy, sortOrder,
  };

  // Skeleton on the first load and when the filters / page change; plain reloads keep the rows
  const [settledKey, setSettledKey] = useState<string | null>(null);
  if (!leads.loading && settledKey !== url.key) setSettledKey(url.key); // remember the last view that finished loading
  const showSkeleton = leads.loading && settledKey !== url.key;

  const rows = useMemo(() => leads.data?.data ?? [], [leads.data]);
  const total = leads.data?.meta.total ?? 0;

  const filterCount = ["source", "priority", "followUp", "ownerId"].filter((k) => url.get(k)).length + (archived ? 1 : 0);
  const hasFilters = !!(url.get("search") || status || filterCount);
  const keepSp = () => {
    const next = new URLSearchParams();
    LIST_PARAMS.forEach((k) => { const v = sp.get(k); if (v) next.set(k, v); });
    const qs = next.toString();
    return qs ? `?${qs}` : "";
  };
  const open = (leadId: string, how: "push" | "replace" = "push") => router[how](`/leads/${leadId}${keepSp()}`, { scroll: false });

  function clearAll() {
    setSearchText("");
    url.set({ search: "", status: "", source: "", priority: "", followUp: "", ownerId: "", archived: "", page: "" });
  }

  // J / K move through the list, Enter focuses the detail, / jumps to search
  const rowsRef = useRef(rows);
  useEffect(() => { rowsRef.current = rows; });
  const selRef = useRef(selectedId);
  useEffect(() => { selRef.current = selectedId; });
  const openRef = useRef(open);
  useEffect(() => { openRef.current = open; });
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTyping(e.target)) return;
      if (e.key === "/") { e.preventDefault(); searchRef.current?.focus(); return; }
      const list = rowsRef.current;
      if (e.key === "j" || e.key === "k") {
        if (!list.length) return;
        e.preventDefault();
        const i = list.findIndex((l) => l.id === selRef.current);
        const next = list[i < 0 ? 0 : Math.max(0, Math.min(list.length - 1, i + (e.key === "j" ? 1 : -1)))];
        if (next.id !== selRef.current) openRef.current(next.id, "replace");
        document.getElementById(`lead-row-${next.id}`)?.scrollIntoView({ block: "nearest" });
      } else if (e.key === "Enter" && (e.target === document.body || listRef.current?.contains(e.target as Node))) {
        document.getElementById("lead-detail")?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const chips: { key: string; label: string }[] = [];
  if (url.get("source")) chips.push({ key: "source", label: `Source: ${SOURCE_LABEL[url.get("source") as keyof typeof SOURCE_LABEL] ?? url.get("source")}` });
  if (url.get("priority")) chips.push({ key: "priority", label: `Priority: ${PRIORITY_LABEL[url.get("priority") as keyof typeof PRIORITY_LABEL] ?? url.get("priority")}` });
  if (url.get("followUp")) chips.push({ key: "followUp", label: `Follow-up: ${FOLLOW_UP_LABEL[url.get("followUp") as keyof typeof FOLLOW_UP_LABEL] ?? url.get("followUp")}` });
  if (isAdmin && url.get("ownerId")) chips.push({ key: "ownerId", label: `Owner: ${users.data?.find((u) => u.id === url.get("ownerId"))?.name ?? "..."}` });
  if (archived) chips.push({ key: "archived", label: "Archived included" });

  const statusOptions = [{ value: "", label: "All" }, ...toOptions(STATUS_LABEL)];

  return (
    <div className="flex h-full min-h-0">
      <PageHeader title="Leads" actions={<>
        <ExportCsvButton path="/leads/export" query={exportQuery} />
        <ImportCsvButton entity="leads" noun="lead" onImported={() => { notifyLeadsChanged(); }} />
        <Button icon={faPlus} onClick={() => setShowCreate(true)}>New lead</Button>
      </>} />

      {/* List pane. Below 1100px the list and the detail stack: with a lead open only the detail shows. */}
      <section aria-label="Leads" className={`flex w-[420px] shrink-0 flex-col border-r border-slate-200 bg-white max-[1099px]:w-full max-[1099px]:border-r-0 ${selectedId ? "max-[1099px]:hidden" : ""}`}>
        <div className="flex flex-col gap-2 border-b border-slate-200 px-3 py-2.5">
          <label className="flex h-[30px] items-center gap-2 rounded-md border border-slate-200 bg-white pl-[9px] pr-1.5 text-slate-400 focus-within:border-indigo-600 focus-within:ring-2 focus-within:ring-indigo-100">
            <Icon icon={faMagnifyingGlass} className="text-xs" />
            <input
              ref={searchRef}
              type="search"
              aria-label="Search leads"
              placeholder="Search name, company, email, phone"
              autoComplete="off"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") { e.stopPropagation(); if (searchText) setSearchText(""); else searchRef.current?.blur(); }
                else if (e.key === "ArrowDown" || e.key === "Enter") { e.preventDefault(); listRef.current?.focus(); }
              }}
              className="min-w-0 flex-1 bg-transparent text-slate-900 outline-none placeholder:text-slate-400 [&::-webkit-search-cancel-button]:hidden"
            />
            <Kbd>/</Kbd>
          </label>
          <Segmented size="sm" aria-label="Status" value={status} onChange={(v) => url.set({ status: v, page: "" })} options={statusOptions} />
          <div className="flex items-center gap-2">
            <Popover
              align="left"
              trigger={<button type="button" className="press inline-flex h-[26px] items-center gap-1.5 rounded-md border border-slate-200 bg-white px-[9px] text-xs font-medium hover:bg-slate-100"><Icon icon={faFilter} className="text-[10px] text-slate-500" />Filters{filterCount ? ` (${filterCount})` : ""}</button>}
              className="w-64 p-3"
            >
              {({ close }) => (
                <div className="space-y-2.5">
                  <Select label="Source" value={url.get("source")} onChange={(e) => url.set({ source: e.target.value, page: "" })} options={withAny("Any source", SOURCE_LABEL)} />
                  <Select label="Priority" value={url.get("priority")} onChange={(e) => url.set({ priority: e.target.value, page: "" })} options={withAny("Any priority", PRIORITY_LABEL)} />
                  <Select label="Follow-up" value={url.get("followUp")} onChange={(e) => url.set({ followUp: e.target.value, page: "" })} options={withAny("Any follow-up", FOLLOW_UP_LABEL)} />
                  {isAdmin && (
                    <Select label="Owner" value={url.get("ownerId")} onChange={(e) => url.set({ ownerId: e.target.value, page: "" })}
                      options={[{ value: "", label: "Anyone" }, ...(users.data ?? []).map((u) => ({ value: u.id, label: u.name }))]} />
                  )}
                  <label className="flex items-center gap-2 py-0.5 text-slate-700">
                    <input type="checkbox" className="size-[15px] accent-indigo-600" checked={archived} onChange={(e) => url.set({ archived: e.target.checked ? "1" : "", page: "" })} />
                    Show archived
                  </label>
                  <div className="flex justify-between pt-1">
                    <Button size="sm" variant="secondary" onClick={() => { clearAll(); close(); }}>Clear filters</Button>
                    <Button size="sm" onClick={() => close()}>Done</Button>
                  </div>
                </div>
              )}
            </Popover>
            <Segmented
              size="sm"
              aria-label="Sort"
              className="ml-auto"
              value={sortBy}
              onChange={(v) => url.set({ sortBy: v === "updatedAt" ? "" : v, sortOrder: v === sortBy ? (sortOrder === "desc" ? "asc" : "") : "", page: "" })}
              options={(["updatedAt", "createdAt"] as const).map((k) => ({
                value: k,
                label: (
                  <>
                    {k === "updatedAt" ? "Updated" : "Created"}
                    {sortBy === k && <Icon icon={faChevronDown} className={`text-[9px] ${sortOrder === "asc" ? "rotate-180" : ""}`} />}
                  </>
                ),
              }))}
            />
          </div>
          {(chips.length > 0 || hasFilters) && (
            <div className="flex flex-wrap items-center gap-1">
              {chips.map((c) => (
                <span key={c.key} className="inline-flex h-[22px] items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 pl-2 pr-1 text-xs text-indigo-900">
                  {c.label}
                  <button type="button" aria-label={`Remove filter: ${c.label}`} onClick={() => url.set({ [c.key]: "", page: "" })} className="press grid size-4 place-items-center rounded-full text-[10px] hover:bg-indigo-100">
                    <Icon icon={faXmark} />
                  </button>
                </span>
              ))}
              {hasFilters && <button type="button" className="ml-1 text-xs text-indigo-600 hover:underline" onClick={clearAll}>Clear</button>}
            </div>
          )}
        </div>

        <div
          ref={listRef}
          role="listbox"
          tabIndex={0}
          aria-label="Leads list"
          aria-activedescendant={selectedId ? `lead-row-${selectedId}` : undefined}
          className="min-h-0 flex-1 overflow-auto focus-visible:outline-offset-[-2px]"
        >
          {leads.error ? <div className="p-3"><Alert>{leads.error}</Alert></div>
            : showSkeleton ? <SkeletonRows rows={9} label="Loading leads" />
            : rows.length === 0 ? (
              <div className="px-4 py-7 text-center text-slate-500">
                <p className="font-semibold text-slate-900">{hasFilters ? "No leads match these filters" : "No leads yet"}</p>
                <p className="mt-0.5">{hasFilters ? "Try a different search or clear the filters." : "Create your first lead to get started."}</p>
                <div className="mt-3">
                  {hasFilters ? <Button variant="secondary" onClick={clearAll}>Clear filters</Button> : <Button icon={faPlus} onClick={() => setShowCreate(true)}>New lead</Button>}
                </div>
              </div>
            ) : (
              <div className={leads.loading ? "opacity-60" : ""}>
                {rows.map((l) => {
                  const on = l.id === selectedId;
                  return (
                    <div
                      key={l.id}
                      id={`lead-row-${l.id}`}
                      role="option"
                      aria-selected={on}
                      onClick={() => { open(l.id); }}
                      className={`grid h-9 cursor-pointer grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_28px_112px_8px] items-center gap-2.5 border-b border-slate-100 px-3 ${on ? "bg-indigo-50" : "hover:bg-slate-50"} ${l.archivedAt ? "text-slate-400" : ""}`}
                    >
                      <span className={`truncate font-medium ${l.archivedAt ? "" : "text-slate-900"}`}>{l.name}</span>
                      <span className={`truncate ${l.archivedAt ? "" : "text-slate-500"}`}>{l.company?.name ?? l.companyName ?? ""}</span>
                      <span className="inline-flex items-center justify-end gap-1 text-xs tabular-nums text-slate-700" title={`Score ${l.score.value}, ${BAND_LABEL[l.score.band].toLowerCase()}`}><Dot color={BAND_COLOR[l.score.band]} className="size-1.5" /><span className="sr-only">{BAND_LABEL[l.score.band]}, score </span>{l.score.value}</span>
                      <span className={`truncate text-right text-xs ${l.nextFollowUp?.isOverdue ? "text-warn" : "text-slate-500"}`}>
                        {l.archivedAt ? "Archived" : l.nextFollowUp ? formatFollowUp(l.nextFollowUp.dueDate, l.nextFollowUp.isOverdue) : ""}
                      </span>
                      <Dot color={STATUS_COLOR[l.status]} />
                    </div>
                  );
                })}
              </div>
            )}
        </div>

        <div className="border-t border-slate-200 px-3 pb-2 pt-0.5 text-xs text-slate-500">
          <Pagination
            page={leads.data?.meta.page ?? page}
            totalPages={leads.data?.meta.totalPages ?? 1}
            total={total}
            pageSize={PAGE_SIZE}
            onChange={(p) => url.set({ page: p === 1 ? "" : String(p) })}
          />
          <div className="flex items-center gap-2.5 max-[1099px]:hidden">
            <span><Kbd>J</Kbd> <Kbd>K</Kbd> move</span>
            <span><Kbd>Enter</Kbd> open</span>
            <span><Kbd>/</Kbd> search</span>
          </div>
        </div>
      </section>

      <div className={`min-w-0 flex-1 ${selectedId ? "" : "max-[1099px]:hidden"}`}>{children}</div>

      <Modal open={showCreate} title="New lead" widthClass="max-w-2xl" onClose={() => setShowCreate(false)}>
        <LeadForm
          onCancel={() => setShowCreate(false)}
          onSaved={(lead) => {
            setShowCreate(false);
            toast(`Lead created: ${lead.name}`);
            setSearchText("");
            router.push(`/leads/${lead.id}`); // no list params: the new lead is always visible
            leads.reload();
          }}
        />
      </Modal>
    </div>
  );
}
