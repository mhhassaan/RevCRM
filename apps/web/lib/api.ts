import type { ApiErrorBody } from "./types";

/** Error thrown for any non-2xx response; `messages` is always an array for easy display. */
export class ApiError extends Error {
  constructor(public status: number, public messages: string[]) {
    super(messages.join(", "));
  }
}

interface Options {
  method?: string;
  body?: unknown;
  /** Query params; undefined / empty values are skipped. */
  query?: Record<string, string | number | boolean | undefined>;
}

/** Tiny fetch wrapper: same-origin /api (proxied to Nest), sends the cookie, parses errors. */
export async function api<T = unknown>(path: string, opts: Options = {}): Promise<T> {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(opts.query ?? {})) {
    if (v !== undefined && v !== "") params.set(k, String(v));
  }
  const qs = params.toString();

  const res = await fetch(`/api${path}${qs ? `?${qs}` : ""}`, {
    method: opts.method ?? "GET",
    credentials: "include",
    headers: opts.body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });

  if (res.ok) {
    return (res.status === 204 ? undefined : await res.json()) as T;
  }

  // The login endpoint legitimately returns 401 (wrong password) — show it, don't redirect.
  if (res.status === 401 && !path.startsWith("/auth/login") && typeof window !== "undefined") {
    // Clear the stale cookie first, otherwise proxy.ts would bounce /login back to /dashboard (loop)
    fetch("/api/auth/logout", { method: "POST", credentials: "include" })
      .catch(() => {})
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload on purpose
      .finally(() => (window.location.href = "/login"));
  }
  let body: Partial<ApiErrorBody> = {};
  try {
    body = await res.json();
  } catch {
    /* non-JSON error body */
  }
  const msg = body.message ?? res.statusText ?? "Something went wrong";
  throw new ApiError(res.status, Array.isArray(msg) ? msg : [msg]);
}
