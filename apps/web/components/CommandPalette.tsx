"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  faAddressBook, faBuilding, faBullseye, faChevronLeft, faChevronRight, faGaugeHigh, faHandshake, faListCheck,
  faMagnifyingGlass, faPlus, faRightFromBracket, faUserGear, type IconDefinition,
} from "@fortawesome/free-solid-svg-icons";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { useDebounced } from "@/lib/hooks";
import type { Company, Contact, Deal, Lead, Paginated, User } from "@/lib/types";
import { Icon, Kbd } from "@/components/ui";

interface Item {
  group: string;
  icon: IconDefinition;
  label: string;
  sub?: string;
  run: () => void;
}

interface Props {
  user: User;
  collapsed: boolean;
  onClose: () => void;
  onToggleSidebar: () => void;
  onSignOut: () => void;
}

/**
 * Ctrl/Cmd+K palette: pages, "New ..." commands and live search over leads, deals, contacts and companies.
 * No open animation on purpose (keyboard-triggered, used many times a day).
 * "New x" commands navigate to `/x?new=1`; the page that owns the form opens it (see useOnNewParam).
 */
export function CommandPalette({ user, collapsed, onClose, onToggleSidebar, onSignOut }: Props) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [act, setAct] = useState(0);
  const [found, setFound] = useState<{ q: string; items: Item[] } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const dq = useDebounced(query.trim(), 150);
  const isAdmin = user.role === "ADMIN";

  // Focus the input, give focus back to whatever had it when the palette closes
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    return () => { if (back && document.body.contains(back)) back.focus(); };
  }, []);

  // Live search (debounced 150ms); stale responses are dropped
  useEffect(() => {
    if (!dq) return;
    let stale = false;
    const go = (href: string) => () => router.push(href);
    const q = { search: dq, pageSize: 4 };
    Promise.allSettled([
      api<Paginated<Lead>>("/leads", { query: q }),
      api<Paginated<Deal>>("/deals", { query: q }),
      api<Paginated<Contact>>("/contacts", { query: q }),
      api<Paginated<Company>>("/companies", { query: q }),
    ]).then(([leads, deals, contacts, companies]) => {
      if (stale) return;
      const items: Item[] = [];
      if (leads.status === "fulfilled") for (const l of leads.value.data) items.push({ group: "Leads", icon: faBullseye, label: l.name, sub: l.company?.name ?? l.companyName ?? "", run: go(`/leads/${l.id}`) });
      if (deals.status === "fulfilled") for (const d of deals.value.data) items.push({ group: "Deals", icon: faHandshake, label: d.title, sub: formatMoney(d.value), run: go(`/deals/${d.id}`) });
      if (contacts.status === "fulfilled") for (const c of contacts.value.data) items.push({ group: "Contacts", icon: faAddressBook, label: `${c.firstName} ${c.lastName}`, sub: c.company?.name ?? "", run: go(`/contacts/${c.id}`) });
      if (companies.status === "fulfilled") for (const c of companies.value.data) items.push({ group: "Companies", icon: faBuilding, label: c.name, sub: c.industry ?? "", run: go(`/companies/${c.id}`) });
      setFound({ q: dq, items });
    });
    return () => { stale = true; };
  }, [dq, router]);

  const commands = useMemo<Item[]>(() => {
    const go = (href: string) => () => router.push(href);
    const list: Item[] = [
      { group: "Go to", icon: faGaugeHigh, label: "Dashboard", sub: "Page", run: go("/dashboard") },
      { group: "Go to", icon: faBullseye, label: "Leads", sub: "Page", run: go("/leads") },
      { group: "Go to", icon: faHandshake, label: "Deals", sub: "Page", run: go("/deals") },
      { group: "Go to", icon: faListCheck, label: "Tasks", sub: "Page", run: go("/tasks") },
      { group: "Go to", icon: faAddressBook, label: "Contacts", sub: "Page", run: go("/contacts") },
      { group: "Go to", icon: faBuilding, label: "Companies", sub: "Page", run: go("/companies") },
    ];
    if (isAdmin) list.push({ group: "Go to", icon: faUserGear, label: "Users", sub: "Page", run: go("/users") });
    list.push(
      { group: "Actions", icon: faPlus, label: "New lead", sub: "Create", run: go("/leads?new=1") },
      { group: "Actions", icon: faPlus, label: "New deal", sub: "Create", run: go("/deals?new=1") },
      { group: "Actions", icon: faPlus, label: "New task", sub: "Create", run: go("/tasks?new=1") },
      { group: "Actions", icon: faPlus, label: "New contact", sub: "Create", run: go("/contacts?new=1") },
      { group: "Actions", icon: faPlus, label: "New company", sub: "Create", run: go("/companies?new=1") },
    );
    if (isAdmin) list.push({ group: "Actions", icon: faPlus, label: "New user", sub: "Create", run: go("/users?new=1") });
    list.push(
      { group: "Actions", icon: collapsed ? faChevronRight : faChevronLeft, label: collapsed ? "Expand sidebar" : "Collapse sidebar", sub: "[", run: onToggleSidebar },
      { group: "Actions", icon: faRightFromBracket, label: "Sign out", sub: user.name, run: onSignOut },
    );
    return list;
  }, [router, isAdmin, collapsed, onToggleSidebar, onSignOut, user.name]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const cmds = commands.filter((c) => !q || `${c.label} ${c.group}`.toLowerCase().includes(q));
    const hits = dq && found?.q === dq ? found.items : [];
    return [...cmds, ...hits];
  }, [commands, query, dq, found]);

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

  let lastGroup = "";
  return (
    <div
      className="fixed inset-0 z-100 flex items-start justify-center bg-slate-900/35 pt-24"
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div role="dialog" aria-modal="true" aria-label="Command palette" onKeyDown={(e) => { if (e.key === "Tab") e.preventDefault(); }} className="w-[580px] max-w-[calc(100vw-32px)] overflow-hidden rounded-[10px] border border-slate-200 bg-white shadow-dialog">
        <div className="flex h-[46px] items-center gap-2.5 border-b border-slate-200 px-3.5 text-slate-400">
          <Icon icon={faMagnifyingGlass} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setAct(0); }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setAct(Math.min(items.length - 1, active + 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setAct(Math.max(0, active - 1)); }
              else if (e.key === "Enter") { e.preventDefault(); run(active); }
              else if (e.key === "Escape") { e.preventDefault(); onClose(); }
            }}
            placeholder="Search leads, deals, contacts, or type a command"
            autoComplete="off"
            spellCheck={false}
            role="combobox"
            aria-expanded
            aria-controls="palette-list"
            aria-activedescendant={items.length ? `palette-${active}` : undefined}
            aria-label="Command palette search"
            className="flex-1 bg-transparent text-[15px] text-slate-900 outline-none placeholder:text-slate-400"
          />
        </div>
        <div ref={listRef} id="palette-list" role="listbox" className="max-h-[380px] overflow-auto p-1">
          {items.map((it, i) => {
            const header = it.group !== lastGroup;
            lastGroup = it.group;
            return (
              <div key={`${it.group}-${it.label}-${i}`}>
                {header && <div className="px-2.5 pb-1 pt-2 text-[11.5px] font-medium text-slate-500">{it.group}</div>}
                <div
                  id={`palette-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onClick={() => run(i)}
                  onPointerMove={() => { if (i !== active) setAct(i); }}
                  className={`flex h-[34px] cursor-pointer items-center gap-2.5 rounded-md px-2.5 ${i === active ? "bg-indigo-50" : ""}`}
                >
                  <Icon icon={it.icon} fixedWidth className="text-slate-500" />
                  <span className="truncate">{it.label}</span>
                  {it.sub && <span className="ml-auto whitespace-nowrap text-xs text-slate-500">{it.sub}</span>}
                </div>
              </div>
            );
          })}
          {items.length === 0 && <p className="px-4 py-6 text-center text-slate-500">{dq && found?.q !== dq ? "Searching..." : "No results."}</p>}
        </div>
        <div className="flex gap-3.5 border-t border-slate-200 px-3.5 py-2 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5"><Kbd>Up</Kbd><Kbd>Down</Kbd> Navigate</span>
          <span className="inline-flex items-center gap-1.5"><Kbd>Enter</Kbd> Open</span>
          <span className="inline-flex items-center gap-1.5"><Kbd>Esc</Kbd> Close</span>
        </div>
      </div>
    </div>
  );
}
