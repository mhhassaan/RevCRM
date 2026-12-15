"use client";
import { useEffect } from "react";

/** Records the user opened recently, shown in the command palette before they type. Browser-local only. */
export type RecentKind = "lead" | "deal" | "contact" | "company";
export interface RecentItem { kind: RecentKind; id: string; label: string; sub?: string }

const KEY = "revcrm.recent";
const MAX = 6;

export function readRecent(): RecentItem[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.slice(0, MAX) : [];
  } catch {
    return [];
  }
}

export function rememberRecent(item: RecentItem) {
  try {
    const rest = readRecent().filter((r) => !(r.kind === item.kind && r.id === item.id));
    localStorage.setItem(KEY, JSON.stringify([item, ...rest].slice(0, MAX)));
  } catch {
    /* storage unavailable: nothing to remember */
  }
}

/** Call on a detail page; pass null until the record has loaded. */
export function useRememberRecent(item: RecentItem | null) {
  const key = item ? `${item.kind}:${item.id}:${item.label}:${item.sub ?? ""}` : "";
  useEffect(() => {
    if (item) rememberRecent(item);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
