"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { api, ApiError } from "./api";

/** Delay a fast-changing value (e.g. what the user types) so we don't call the API on every keystroke. */
export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/**
 * Read/write list state (search, filters, page, sort) in the URL query string,
 * so a refresh or a shared link shows the same view.
 * `set({ status: "NEW", page: "" })` - empty string removes the param.
 */
export function useUrlState() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const get = (key: string) => sp.get(key) ?? "";
  const set = (updates: Record<string, string>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (v === "") next.delete(k);
      else next.set(k, v);
    }
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  return { get, set, key: sp.toString() };
}

export interface Loaded<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  status: number | null;
  reload: () => void;
}

interface Settled<T> {
  key: string; // which request this result belongs to
  data: T | null;
  error: string | null;
  status: number | null;
}

/**
 * GET `path` whenever path/query change (or reload() is called).
 * Out-of-date responses are ignored. Pass path=null to skip the request.
 * While a new request is running the previous data stays available, so tables don't flash empty.
 */
export function useApi<T>(path: string | null, query?: Record<string, string | number | boolean | undefined>): Loaded<T> {
  const [tick, setTick] = useState(0);
  const [settled, setSettled] = useState<Settled<T> | null>(null);
  const queryKey = JSON.stringify(query ?? {});
  const requestKey = `${path}|${queryKey}|${tick}`;

  useEffect(() => {
    if (path === null) return;
    let stale = false; // set when the effect re-runs, so an old response cannot overwrite a newer one
    api<T>(path, { query: JSON.parse(queryKey) })
      .then((data) => !stale && setSettled({ key: requestKey, data, error: null, status: 200 }))
      .catch((e) => {
        if (stale) return;
        const isApi = e instanceof ApiError;
        setSettled({
          key: requestKey, data: null,
          status: isApi ? e.status : null,
          error: isApi ? e.messages.join(" - ") : "Could not reach the server",
        });
      });
    return () => { stale = true; };
  }, [path, queryKey, requestKey]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  if (path === null) return { data: null, loading: false, error: null, status: null, reload };
  return {
    data: settled?.data ?? null,
    loading: settled?.key !== requestKey,
    error: settled?.key === requestKey ? settled.error : null,
    status: settled?.status ?? null,
    reload,
  };
}

/** Tell the app shell that tasks changed (created, completed, deleted) so the overdue badge refreshes. */
export const notifyTasksChanged = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("crm:tasks-changed"));
};

/**
 * "New ..." commands (command palette, shortcuts) navigate to `/leads?new=1`. A page that owns a create
 * form calls this: `cb` runs once when `?new=1` is present, and the param is removed from the URL.
 */
export function useOnNewParam(cb: () => void) {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const wants = sp.get("new") === "1";
  const cbRef = useRef(cb);
  useEffect(() => { cbRef.current = cb; });
  useEffect(() => {
    if (!wants) return;
    cbRef.current();
    const next = new URLSearchParams(sp.toString());
    next.delete("new");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [wants, sp, router, pathname]);
}
