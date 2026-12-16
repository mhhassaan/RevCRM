"use client";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { faChevronDown, faXmark } from "@fortawesome/free-solid-svg-icons";
import { api } from "@/lib/api";
import { useDebounced } from "@/lib/hooks";
import type { Paginated } from "@/lib/types";
import { Field, fieldClass } from "./Input";
import { Icon } from "./Icon";

interface Props<T extends { id: string }> {
  label: string;
  /** Selected record id, "" for none. */
  value: string;
  onChange: (id: string, item: T | null) => void;
  /** List endpoint with a `search` param, e.g. "/leads". `${endpoint}/${id}` must return one record. */
  endpoint: string;
  /** Extra query params (filters) sent with every search. */
  query?: Record<string, string | number | boolean | undefined>;
  getLabel: (item: T) => string;
  /** Second line in the list, e.g. the company of a lead. */
  getSub?: (item: T) => string | undefined;
  /** Singular noun for messages: "No leads match", "Select a lead". */
  noun: string;
  /** Plural when it is not just noun + "s". */
  nounPlural?: string;
  /** Text shown when nothing is selected. */
  placeholder?: string;
  /** Label for the selected record when the caller already knows it (skips the fetch by id). */
  initialLabel?: string;
  required?: boolean;
  /** Shows a clear button while something is selected (use for optional fields). */
  clearable?: boolean;
  disabled?: boolean;
  hint?: string;
}

const PAGE_SIZE = 20;

/**
 * Async search combobox (ARIA 1.2 combobox with a listbox popup) for pickers that must not be
 * limited to the first page of records. Type to search the list endpoint (debounced 200ms, 20 rows);
 * ArrowUp/Down move, Enter picks, Escape closes the list (a second Escape closes the dialog around it).
 * When editing it shows the current record's label, fetching it by id if the caller does not know it.
 */
export function SearchSelect<T extends { id: string }>({
  label, value, onChange, endpoint, query, getLabel, getSub, noun, nounPlural, placeholder, initialLabel,
  required, clearable, disabled, hint,
}: Props<T>) {
  const fid = useId();
  const listId = `${fid}-list`;
  const optionId = (i: number) => `${fid}-opt-${i}`;
  const plural = nounPlural ?? `${noun}s`;

  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState<string | null>(null); // null = show the selected label
  const [items, setItems] = useState<T[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [active, setActive] = useState(0);
  const [rect, setRect] = useState<{ left: number; top: number; width: number; up: boolean } | null>(null);
  const [selected, setSelected] = useState<{ id: string; label: string } | null>(
    value && initialLabel ? { id: value, label: initialLabel } : null,
  );

  // Label of the current selection: from the caller, from the last pick, or fetched by id once
  useEffect(() => {
    if (!value || selected?.id === value) return;
    let stale = false;
    api<T>(`${endpoint}/${value}`)
      .then((item) => { if (!stale) setSelected({ id: value, label: getLabel(item) }); })
      .catch(() => { if (!stale) setSelected({ id: value, label: `Unavailable ${noun}` }); });
    return () => { stale = true; };
    // getLabel is a fresh closure every render; the id is what matters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, selected?.id, endpoint]);

  const search = useDebounced(typed ?? "", 200);
  const queryKey = JSON.stringify(query ?? {});
  useEffect(() => {
    if (!open) return;
    let stale = false;
    api<Paginated<T>>(endpoint, { query: { ...(query ?? {}), search, pageSize: PAGE_SIZE } })
      .then((r) => { if (stale) return; setItems(r.data); setState("idle"); setActive(0); })
      .catch(() => { if (!stale) setState("error"); });
    return () => { stale = true; };
    // `query` is covered by queryKey
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, search, endpoint, queryKey]);

  // The results are for the debounced term: show "Searching" until they catch up with what is typed
  const waiting = state === "loading" || (typed ?? "") !== search;

  const place = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const up = r.bottom + 260 > innerHeight && r.top > 260;
    setRect({ left: r.left, top: up ? r.top - 4 : r.bottom + 4, width: r.width, up });
  }, []);
  useLayoutEffect(() => {
    if (!open) return;
    place();
    addEventListener("resize", place);
    addEventListener("scroll", place, true);
    return () => { removeEventListener("resize", place); removeEventListener("scroll", place, true); };
  }, [open, place]);

  // Outside press closes the list (the input itself and the list are inside)
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (inputRef.current?.contains(t) || document.getElementById(listId)?.contains(t)) return;
      close();
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  });

  // The native "required" check needs the id, not the text: report it through the input's validity
  useEffect(() => {
    inputRef.current?.setCustomValidity(required && !value ? `Select a ${noun}` : "");
  }, [required, value, noun]);

  function close() {
    setOpen(false);
    setTyped(null);
    setState("idle");
  }
  function openList() {
    if (disabled || open) return;
    setOpen(true);
    setState("loading");
  }
  function pick(item: T) {
    setSelected({ id: item.id, label: getLabel(item) });
    onChange(item.id, item);
    close();
  }

  const shown = typed ?? (value ? selected?.label ?? "" : "");
  const hasItems = items.length > 0 && !waiting;

  return (
    <Field label={label} hint={hint} id={fid}>
      <span className="relative block">
        <input
          ref={inputRef}
          id={fid}
          role="combobox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={open && hasItems ? optionId(active) : undefined}
          aria-describedby={hint ? `${fid}-msg` : undefined}
          autoComplete="off"
          disabled={disabled}
          required={required}
          placeholder={placeholder ?? `Search ${plural}`}
          value={shown}
          onChange={(e) => { setTyped(e.target.value); setState("loading"); if (!open) setOpen(true); }}
          onFocus={openList}
          onClick={openList}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              if (!open) { openList(); return; }
              if (items.length) setActive((a) => (e.key === "ArrowDown" ? (a + 1) % items.length : (a - 1 + items.length) % items.length));
            } else if (e.key === "Enter") {
              if (open) { e.preventDefault(); if (hasItems && items[active]) pick(items[active]); }
            } else if (e.key === "Escape") {
              if (open) { e.preventDefault(); e.stopPropagation(); close(); }
            } else if (e.key === "Tab") {
              close();
            }
          }}
          className={`h-[30px] ${fieldClass} ${clearable && value ? "pr-14" : "pr-7"}`}
        />
        {clearable && value && !disabled && (
          <button
            type="button"
            aria-label={`Clear ${label.toLowerCase()}`}
            onClick={() => { onChange("", null); setSelected(null); close(); inputRef.current?.focus(); }}
            className="press absolute right-6 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded text-slate-400 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-indigo-600"
          >
            <Icon icon={faXmark} className="text-[11px]" />
          </button>
        )}
        <Icon icon={faChevronDown} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-slate-400" />
      </span>
      {open && rect && createPortal(
        <div
          id={listId}
          role="listbox"
          aria-label={label}
          style={{ left: rect.left, top: rect.top, width: rect.width, transform: rect.up ? "translateY(-100%)" : undefined, transformOrigin: rect.up ? "bottom" : "top" }}
          className="fixed z-100 max-h-60 animate-pop overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 shadow-menu motion-reduce:animate-none"
        >
          {waiting && !items.length && <p className="px-2 py-1.5 text-slate-500">Searching...</p>}
          {state === "error" && <p className="px-2 py-1.5 text-warn">Could not load {plural}</p>}
          {state !== "error" && !waiting && !items.length && (
            <p className="px-2 py-1.5 text-slate-500">{typed?.trim() ? `No ${plural} match` : `No ${plural} yet`}</p>
          )}
          {state !== "error" && items.map((it, i) => {
            const sub = getSub?.(it);
            return (
              <div
                key={it.id}
                id={optionId(i)}
                role="option"
                aria-selected={it.id === value}
                // mousedown (not click) so the input keeps focus and the pick lands before blur logic
                onMouseDown={(e) => { e.preventDefault(); pick(it); }}
                onMouseMove={() => { if (active !== i) setActive(i); }}
                className={`flex cursor-pointer items-baseline gap-2 rounded-[5px] px-2 py-1.5 text-sm text-slate-900 ${i === active ? "bg-slate-100" : ""} ${it.id === value ? "font-medium" : ""} ${waiting ? "opacity-60" : ""}`}
              >
                <span className="truncate">{getLabel(it)}</span>
                {sub && <span className="ml-auto shrink-0 truncate text-xs text-slate-500">{sub}</span>}
              </div>
            );
          })}
        </div>,
        document.body,
      )}
    </Field>
  );
}
