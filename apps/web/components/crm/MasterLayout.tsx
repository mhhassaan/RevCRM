"use client";
import Link from "next/link";
import { useRouter, useSelectedLayoutSegment } from "next/navigation";
import { Suspense, useRef, useState, type ReactNode } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Alert, Button, EmptyState, Modal, Pagination, SkeletonRows, useToast } from "@/components/ui";
import { useApi, useOnNewParam, useUrlState } from "@/lib/hooks";
import type { Paginated } from "@/lib/types";
import { faPlus } from "@fortawesome/free-solid-svg-icons";
import { ExportCsvButton } from "./ExportCsvButton";
import { ImportCsvButton, type ImportEntity } from "./ImportCsvButton";
import { SearchField } from "./SearchField";
import { useOnRecordsChanged, notifyRecordsChanged } from "./recordsEvents";
import { useListKeys } from "./useListKeys";

const PAGE_SIZE = 20;

export interface MasterConfig<T extends { id: string; archivedAt: string | null }> {
  title: string; // "Contacts"
  noun: string; // "contact"
  basePath: string; // "/contacts"
  searchPlaceholder: string;
  newLabel: string; // "New contact"
  /** Extra list / export filters read from the URL, e.g. companyId. */
  extraParams?: string[];
  /** The row's content (name first, then muted details). */
  renderRow: (item: T) => ReactNode;
  /** Row grid columns, e.g. "minmax(0,1.2fr) minmax(0,1fr)". */
  columns: string;
  /** The create form; rendered inside the "New x" dialog. */
  form: (p: { onCancel: () => void; onSaved: (item: T) => void }) => ReactNode;
  formWidth?: string;
  /** Created item's display name for the toast. */
  nameOf: (item: T) => string;
}

/** Master-detail layout: list pane on the left (search, pagination, export), selected record on the right. */
export function MasterLayout<T extends { id: string; archivedAt: string | null }>({ config, children }: { config: MasterConfig<T>; children: ReactNode }) {
  return (
    <Suspense fallback={null}>
      <Inner config={config}>{children}</Inner>
    </Suspense>
  );
}

function Inner<T extends { id: string; archivedAt: string | null }>({ config: c, children }: { config: MasterConfig<T>; children: ReactNode }) {
  const router = useRouter();
  const toast = useToast();
  const url = useUrlState();
  const selectedId = useSelectedLayoutSegment();
  const [showCreate, setShowCreate] = useState(false);
  useOnNewParam(() => setShowCreate(true));

  const page = Number(url.get("page")) || 1;
  const filters: Record<string, string | boolean | undefined> = { search: url.get("search"), includeArchived: url.get("archived") === "1" ? true : undefined };
  for (const k of c.extraParams ?? []) filters[k] = url.get(k);
  const list = useApi<Paginated<T>>(c.basePath, { ...filters, page, pageSize: PAGE_SIZE });
  useOnRecordsChanged(list.reload);

  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  useListKeys(listRef, searchRef);

  const rows = list.data?.data ?? [];
  const href = (id: string) => `${c.basePath}/${id}${url.key ? `?${url.key}` : ""}`;

  return (
    <div className="flex h-full min-w-0">
      <PageHeader title={c.title} actions={<>
        <ImportCsvButton entity={c.basePath.slice(1) as ImportEntity} noun={c.noun} onImported={notifyRecordsChanged} />
        <Button icon={faPlus} onClick={() => setShowCreate(true)}>{c.newLabel}</Button>
      </>} />
      <section aria-label={c.title} className={`flex min-h-0 w-[380px] shrink-0 flex-col border-r border-slate-200 bg-white max-[1099px]:w-full max-[1099px]:border-r-0 ${selectedId ? "max-[1099px]:hidden" : ""}`}>
        <div className="flex flex-col gap-2 border-b border-slate-200 px-3 py-2.5">
          <SearchField value={url.get("search")} onSearch={(v) => url.set({ search: v, page: "" })} placeholder={c.searchPlaceholder} label={`Search ${c.title.toLowerCase()}`} inputRef={searchRef} />
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-xs text-slate-600">
              <input type="checkbox" className="accent-indigo-600" checked={url.get("archived") === "1"} onChange={(e) => url.set({ archived: e.target.checked ? "1" : "", page: "" })} />
              Show archived
            </label>
            <ExportCsvButton look="link" path={`${c.basePath}/export`} query={{ ...filters, search: url.get("search") }} />
          </div>
        </div>
        <div ref={listRef} className={`min-h-0 flex-1 overflow-y-auto ${list.loading && list.data ? "opacity-60" : ""}`} aria-label={`${c.title} list`}>
          {list.error && <div className="p-3"><Alert>{list.error}</Alert></div>}
          {!list.data && list.loading ? (
            <SkeletonRows rows={10} />
          ) : list.data && rows.length === 0 ? (
            <EmptyState
              title={url.get("search") ? `No ${c.title.toLowerCase()} match` : `No ${c.title.toLowerCase()} yet`}
              hint={url.get("search") ? "Try a different search." : undefined}
              action={!url.get("search") && <Button icon={faPlus} onClick={() => setShowCreate(true)}>{c.newLabel}</Button>}
            />
          ) : (
            rows.map((item) => {
              const sel = item.id === selectedId;
              return (
                <Link
                  key={item.id}
                  data-row
                  href={href(item.id)}
                  scroll={false}
                  aria-current={sel ? "true" : undefined}
                  style={{ gridTemplateColumns: c.columns }}
                  className={`grid h-9 items-center gap-2.5 border-b border-slate-100 px-3 outline-none focus-visible:shadow-[inset_0_0_0_2px_#4f46e5] ${sel ? "bg-indigo-50" : "hover:bg-slate-50"} ${item.archivedAt ? "text-slate-400" : ""}`}
                >
                  {c.renderRow(item)}
                </Link>
              );
            })
          )}
        </div>
        {list.data && rows.length > 0 && (
          <div className="border-t border-slate-200 px-3">
            <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} pageSize={PAGE_SIZE} onChange={(p) => url.set({ page: p === 1 ? "" : String(p) })} />
          </div>
        )}
      </section>
      <div className={`min-w-0 flex-1 overflow-auto bg-white ${selectedId ? "" : "max-[1099px]:hidden"}`}>{children}</div>

      <Modal open={showCreate} title={c.newLabel} widthClass={c.formWidth ?? "max-w-xl"} onClose={() => setShowCreate(false)}>
        {c.form({
          onCancel: () => setShowCreate(false),
          onSaved: (item) => {
            setShowCreate(false);
            toast(`${c.noun[0].toUpperCase()}${c.noun.slice(1)} created: ${c.nameOf(item)}`);
            notifyRecordsChanged();
            router.push(`${c.basePath}/${item.id}`);
          },
        })}
      </Modal>
    </div>
  );
}
