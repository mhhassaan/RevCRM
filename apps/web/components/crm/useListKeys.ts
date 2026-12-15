"use client";
import { useEffect, type RefObject } from "react";

const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.matches("input, textarea, select") || t.isContentEditable);

/**
 * List keyboard shortcuts: `/` focuses the search field, J / K move focus to the next / previous row
 * (any element with `data-row` inside `listRef`), Enter on a focused row opens it (rows are links or handle Enter).
 * Ignored while typing, with modifier keys, or while a dialog is open.
 */
export function useListKeys(listRef: RefObject<HTMLElement | null>, searchRef: RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (e.key === "/") {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (e.key !== "j" && e.key !== "k") return;
      const rows = Array.from(listRef.current?.querySelectorAll<HTMLElement>("[data-row]") ?? []);
      if (!rows.length) return;
      e.preventDefault();
      const at = rows.indexOf(document.activeElement as HTMLElement);
      const selected = rows.findIndex((r) => r.getAttribute("aria-selected") === "true" || r.getAttribute("aria-current") === "true");
      const from = at >= 0 ? at : selected;
      const next = e.key === "j" ? Math.min(rows.length - 1, from + 1) : Math.max(0, from < 0 ? 0 : from - 1);
      rows[next].focus();
      rows[next].scrollIntoView({ block: "nearest" });
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [listRef, searchRef]);
}
