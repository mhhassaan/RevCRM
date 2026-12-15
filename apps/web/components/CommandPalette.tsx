"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  faAddressBook, faBuilding, faBullseye, faChevronLeft, faChevronRight, faGaugeHigh, faHandshake,
  faListCheck, faGears, faMagnifyingGlass, faRightFromBracket, faUserGear, type IconDefinition,
} from "@fortawesome/free-solid-svg-icons";
import { api } from "@/lib/api";
import { formatMoney, STAGE_COLOR, STAGE_LABEL, STATUS_COLOR, STATUS_LABEL } from "@/lib/format";
import { useDebounced } from "@/lib/hooks";
import { readRecent, type RecentKind } from "@/lib/recent";
import type { Company, Contact, Deal, Lead, Paginated, User } from "@/lib/types";
import { Icon, Kbd } from "@/components/ui";

type Scope = "all" | "leads" | "deals" | "contacts" | "companies";
const SCOPES: { id: Scope; label: string }[] = [
  { id: "all", label: "All" },
  { id: "leads", label: "Leads" },
  { id: "deals", label: "Deals" },
  { id: "contacts", label: "Contacts" },
  { id: "companies", label: "Companies" },
];
const KIND_ICON: Record<RecentKind, IconDefinition> = { lead: faBullseye, deal: faHandshake, contact: faAddressBook, company: faBuilding };
const KIND_LABEL: Record<RecentKind, string> = { lead: "Lead", deal: "Deal", contact: "Contact", company: "Company" };
const KIND_PATH: Record<RecentKind, string> = { lead: "leads", deal: "deals", contact: "contacts", company: "companies" };

interface Item {
  section: string;
  icon: IconDefinition;
  label: string;
  sub?: string;
  /** Right-hand detail: a status/stage dot, a value, or the record kind. */
  meta?: ReactNode;
  /** What Enter does, shown in the footer ("Open lead", "Create deal"). */
  action: string;
  /** Create shortcuts render as a row of tiles instead of list rows. */
  tile?: boolean;
  run: () => void;
}

interface Props {
  user: User;
  collapsed: boolean;
  onClose: () => void;
  onToggleSidebar: () => void;
  onSignOut: () => void;
}

const Dot = ({ color, children }: { color: string; children: ReactNode }) => (
  <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
    <span className="size-1.5 rounded-full" style={{ background: color }} />
    {children}
  </span>
);

/** Bold the part of `text` that matches the query (case-insensitive, first match). */
function Highlight({ text, q }: { text: string; q: string }) {
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="bg-transparent font-semibold text-slate-900">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

/**
 * Ctrl/Cmd+K palette.
 * Empty: recently opened records, create shortcuts, pages. Typing: matching commands + live record search.
 * Tab / Shift+Tab narrows the search to one record type. No open animation (keyboard-triggered, high frequency).
 * "New x" commands navigate to `/x?new=1`; the page that owns the form opens it (see useOnNewParam).
 */
export function CommandPalette({ user, collapsed, onClose, onToggleSidebar, onSignOut }: Props) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<Scope>("all");
  const [act, setAct] = useState(0);
  const [found, setFound] = useState<{ key: string; items: Item[] } | null>(null);
  const [recent] = useState(readRecent);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const dq = useDebounced(query.trim(), 150);
  const searchKey = `${scope}|${dq}`;
  const isAdmin = user.role === "ADMIN";

  // Focus the input, give focus back to whatever had it when the palette closes
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    return () => { if (back && document.body.contains(back)) back.focus(); };
  }, []);

  // Live search (debounced 150ms), only the scoped type when a scope is picked; stale responses are dropped
  useEffect(() => {
    if (!dq) return;
    let stale = false;
    const go = (href: string) => () => router.push(href);
    const n = scope === "all" ? 4 : 10;
    const want = (s: Scope) => scope === "all" || scope === s;
    const get = <T,>(s: Scope, path: string) =>
      want(s) ? api<Paginated<T>>(path, { query: { search: dq, pageSize: n } }) : Promise.resolve(null);
    Promise.allSettled([
      get<Lead>("leads", "/leads"),
      get<Deal>("deals", "/deals"),
      get<Contact>("contacts", "/contacts"),
      get<Company>("companies", "/companies"),
    ]).then(([leads, deals, contacts, companies]) => {
      if (stale) return;
      const items: Item[] = [];
      if (leads.status === "fulfilled" && leads.value)
        for (const l of leads.value.data)
          items.push({ section: "Leads", icon: faBullseye, label: l.name, sub: l.company?.name ?? l.companyName ?? undefined, meta: <Dot color={STATUS_COLOR[l.status]}>{STATUS_LABEL[l.status]}</Dot>, action: "Open lead", run: go(`/leads/${l.id}`) });
      if (deals.status === "fulfilled" && deals.value)
        for (const d of deals.value.data)
          items.push({ section: "Deals", icon: faHandshake, label: d.title, sub: formatMoney(d.value), meta: <Dot color={STAGE_COLOR[d.stage]}>{STAGE_LABEL[d.stage]}</Dot>, action: "Open deal", run: go(`/deals/${d.id}`) });
      if (contacts.status === "fulfilled" && contacts.value)
        for (const c of contacts.value.data)
          items.push({ section: "Contacts", icon: faAddressBook, label: `${c.firstName} ${c.lastName}`, sub: c.company?.name ?? undefined, meta: c.email ? <span className="text-xs text-slate-500">{c.email}</span> : undefined, action: "Open contact", run: go(`/contacts/${c.id}`) });
      if (companies.status === "fulfilled" && companies.value)
        for (const c of companies.value.data)
          items.push({ section: "Companies", icon: faBuilding, label: c.name, sub: c.industry ?? undefined, meta: c.website ? <span className="text-xs text-slate-500">{c.website.replace(/^https?:\/\//, "")}</span> : undefined, action: "Open company", run: go(`/companies/${c.id}`) });
      setFound({ key: `${scope}|${dq}`, items });
    });
    return () => { stale = true; };
  }, [dq, scope, router]);

  const commands = useMemo(() => {
    const go = (href: string) => () => router.push(href);
    const create: Item[] = [
      { section: "Create", icon: faBullseye, label: "Lead", action: "Create lead", tile: true, run: go("/leads?new=1") },
      { section: "Create", icon: faHandshake, label: "Deal", action: "Create deal", tile: true, run: go("/deals?new=1") },
      { section: "Create", icon: faListCheck, label: "Task", action: "Create task", tile: true, run: go("/tasks?new=1") },
      { section: "Create", icon: faAddressBook, label: "Contact", action: "Create contact", tile: true, run: go("/contacts?new=1") },
      { section: "Create", icon: faBuilding, label: "Company", action: "Create company", tile: true, run: go("/companies?new=1") },
    ];
    if (isAdmin) create.push({ section: "Create", icon: faUserGear, label: "User", action: "Create user", tile: true, run: go("/users?new=1") });
    const pages: Item[] = [
      { section: "Go to", icon: faGaugeHigh, label: "Dashboard", action: "Go to Dashboard", run: go("/dashboard") },
      { section: "Go to", icon: faBullseye, label: "Leads", action: "Go to Leads", run: go("/leads") },
      { section: "Go to", icon: faHandshake, label: "Deals", action: "Go to Deals", run: go("/deals") },
      { section: "Go to", icon: faListCheck, label: "Tasks", action: "Go to Tasks", run: go("/tasks") },
      { section: "Go to", icon: faAddressBook, label: "Contacts", action: "Go to Contacts", run: go("/contacts") },
      { section: "Go to", icon: faBuilding, label: "Companies", action: "Go to Companies", run: go("/companies") },
    ];
    if (isAdmin) pages.push({ section: "Go to", icon: faUserGear, label: "Users", action: "Go to Users", run: go("/users") });
    if (isAdmin) pages.push({ section: "Go to", icon: faGears, label: "Automations", action: "Go to Automations", run: go("/automations") });
    const prefs: Item[] = [
      { section: "Workspace", icon: collapsed ? faChevronRight : faChevronLeft, label: collapsed ? "Expand sidebar" : "Collapse sidebar", meta: <Kbd>[</Kbd>, action: collapsed ? "Expand" : "Collapse", run: onToggleSidebar },
      { section: "Workspace", icon: faRightFromBracket, label: "Sign out", sub: user.name, action: "Sign out", run: onSignOut },
    ];
    return { create, pages, prefs };
  }, [router, isAdmin, collapsed, onToggleSidebar, onSignOut, user.name]);

  const items = useMemo<Item[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      if (scope !== "all") return [];
      const rec: Item[] = recent.map((r) => ({
        section: "Recent", icon: KIND_ICON[r.kind], label: r.label, sub: r.sub,
        meta: <span className="text-xs text-slate-400">{KIND_LABEL[r.kind]}</span>,
        action: `Open ${KIND_LABEL[r.kind].toLowerCase()}`,
        run: () => router.push(`/${KIND_PATH[r.kind]}/${r.id}`),
      }));
      return [...rec, ...commands.create, ...commands.pages, ...commands.prefs];
    }
    const hits = found?.key === searchKey ? found.items : [];
    if (scope !== "all") return hits;
    const match = (c: Item) => `${c.label} ${c.section} ${c.action}`.toLowerCase().includes(q);
    // Typed: commands lose the tile layout and read as plain rows
    const cmds = [...commands.create, ...commands.pages, ...commands.prefs].filter(match).map((c) => ({ ...c, tile: false, label: c.tile ? `New ${c.label.toLowerCase()}` : c.label, section: "Commands" }));
    return [...hits, ...cmds];
  }, [query, scope, recent, commands, found, searchKey, router]);

  const active = Math.min(act, Math.max(items.length - 1, 0));
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active, items]);

  function run(i: number) {
    const it = items[i];
    if (!it) return;
    onClose();
    it.run();
  }

  function cycleScope(dir: 1 | -1) {
    const i = SCOPES.findIndex((s) => s.id === scope);
    setScope(SCOPES[(i + dir + SCOPES.length) % SCOPES.length].id);
    setAct(0);
  }

  function onKey(e: React.KeyboardEvent) {
    const tileRow = items[active]?.tile;
    if (e.key === "ArrowDown") { e.preventDefault(); setAct(Math.min(items.length - 1, tileRow ? items.findIndex((x, j) => j > active && !x.tile) : active + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setAct(Math.max(0, tileRow ? items.findIndex((x) => x.tile) - 1 : active - 1)); }
    else if (tileRow && e.key === "ArrowRight" && items[active + 1]?.tile) { e.preventDefault(); setAct(active + 1); }
    else if (tileRow && e.key === "ArrowLeft" && items[active - 1]?.tile) { e.preventDefault(); setAct(active - 1); }
    else if (e.key === "Tab") { e.preventDefault(); cycleScope(e.shiftKey ? -1 : 1); }
    else if (e.key === "Enter") { e.preventDefault(); run(active); }
    else if (e.key === "Escape") { e.preventDefault(); onClose(); }
  }

  // Group consecutive items by section, keeping their global index for keyboard selection
  const sections: { name: string; rows: { it: Item; i: number }[] }[] = [];
  items.forEach((it, i) => {
    const last = sections[sections.length - 1];
    if (last && last.name === it.section) last.rows.push({ it, i });
    else sections.push({ name: it.section, rows: [{ it, i }] });
  });

  const searching = !!dq && found?.key !== searchKey;
  const scopeLabel = SCOPES.find((s) => s.id === scope)!.label.toLowerCase();
  const q = query.trim();

  return (
    <div
      className="fixed inset-0 z-100 flex items-start justify-center bg-slate-900/30 pt-[12vh]"
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div role="dialog" aria-modal="true" aria-label="Command palette" onKeyDown={onKey} className="w-[640px] max-w-[calc(100vw-32px)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-dialog">
        <div className="flex items-center gap-3 px-4 pt-3.5 pb-3">
          <Icon icon={faMagnifyingGlass} className="text-[15px] text-slate-400" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setAct(0); }}
            placeholder={scope === "all" ? "Find a record or run a command" : `Search ${scopeLabel}`}
            autoComplete="off"
            spellCheck={false}
            role="combobox"
            aria-expanded
            aria-controls="palette-list"
            aria-activedescendant={items.length ? `palette-${active}` : undefined}
            aria-label="Command palette search"
            className="h-7 flex-1 bg-transparent text-base text-slate-900 outline-none placeholder:text-slate-400"
          />
          {searching && <span className="text-xs text-slate-400">Searching</span>}
        </div>

        <div role="tablist" aria-label="Search in" className="flex items-center gap-1 border-b border-slate-200 px-3 pb-2.5">
          {SCOPES.map((s) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={scope === s.id}
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => { setScope(s.id); setAct(0); inputRef.current?.focus(); }}
              className={`press h-6 rounded-md px-2 text-xs font-medium ${scope === s.id ? "bg-slate-900 text-white" : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"}`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div ref={listRef} id="palette-list" role="listbox" className="max-h-[400px] overflow-auto px-2 pb-2">
          {sections.map(({ name, rows }) => (
            <div key={name} role="group" aria-label={name}>
              <div className="px-2 pb-1 pt-3 text-xs font-medium text-slate-400">{name}</div>
              {rows[0].it.tile ? (
                <div className="grid grid-cols-6 gap-1.5 px-1 pb-1">
                  {rows.map(({ it, i }) => (
                    <div
                      key={it.label}
                      id={`palette-${i}`}
                      role="option"
                      aria-selected={i === active}
                      onClick={() => run(i)}
                      onPointerMove={() => { if (i !== active) setAct(i); }}
                      className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-lg border px-1 py-2.5 text-xs font-medium ${i === active ? "border-slate-300 bg-slate-50 text-slate-900" : "border-slate-200 text-slate-600"}`}
                    >
                      <Icon icon={it.icon} className="text-sm text-slate-500" />
                      {it.label}
                    </div>
                  ))}
                </div>
              ) : (
                rows.map(({ it, i }) => (
                  <div
                    key={`${it.label}-${i}`}
                    id={`palette-${i}`}
                    role="option"
                    aria-selected={i === active}
                    onClick={() => run(i)}
                    onPointerMove={() => { if (i !== active) setAct(i); }}
                    className={`flex h-10 cursor-pointer items-center gap-3 rounded-lg px-2 ${i === active ? "bg-slate-100" : ""}`}
                  >
                    <span className="grid size-7 shrink-0 place-items-center rounded-md border border-slate-200 bg-white text-[12px] text-slate-500">
                      <Icon icon={it.icon} />
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      <span className="text-slate-800"><Highlight text={it.label} q={q} /></span>
                      {it.sub && <span className="ml-2 text-xs text-slate-400">{it.sub}</span>}
                    </span>
                    {it.meta && <span className="shrink-0">{it.meta}</span>}
                  </div>
                ))
              )}
            </div>
          ))}
          {items.length === 0 && (
            <div className="px-4 py-10 text-center">
              {searching ? (
                <p className="text-slate-400">Searching {scopeLabel === "all" ? "records" : scopeLabel}</p>
              ) : q ? (
                <>
                  <p className="text-slate-700">Nothing matches &ldquo;{q}&rdquo;</p>
                  <p className="mt-1 text-xs text-slate-400">{scope === "all" ? "Try a name, company or email." : "Press Tab to search everything."}</p>
                </>
              ) : (
                <p className="text-slate-400">Type to search {scopeLabel}</p>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-4 border-t border-slate-200 bg-slate-50/70 px-4 py-2 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5"><Kbd>Tab</Kbd> Change scope</span>
          <span className="ml-auto inline-flex items-center gap-1.5">
            {items[active] && <><span className="text-slate-700">{items[active].action}</span><Kbd>Enter</Kbd></>}
          </span>
          <span className="inline-flex items-center gap-1.5"><Kbd>Esc</Kbd></span>
        </div>
      </div>
    </div>
  );
}
