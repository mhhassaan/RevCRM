import type { ApiErrorBody } from "./types";

/** Error thrown for any non-2xx response; `messages` is always an array for easy display. */
export class ApiError extends Error {
  constructor(public status: number, public messages: string[], public report?: unknown) {
    super(messages.join(", "));
  }
}

interface Options {
  method?: string;
  body?: unknown;
  /** Query params; undefined / empty values are skipped. */
  query?: Record<string, string | number | boolean | undefined>;
}

type Query = NonNullable<Options["query"]>;

function buildUrl(path: string, query: Query = {}) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== "") params.set(k, String(v));
  }
  const qs = params.toString();
  return `/api${path}${qs ? `?${qs}` : ""}`;
}

/** Turn a non-2xx response into an ApiError (and send a signed-out user to /login). */
async function toApiError(res: Response, path: string): Promise<ApiError> {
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
  return new ApiError(res.status, Array.isArray(msg) ? msg : [msg], (body as { report?: unknown }).report);
}

/**
 * The browser's IANA zone (e.g. "Asia/Karachi"), sent with every call so the API counts days
 * (dashboard ranges, "due today", CSV dates) in the user's zone unless APP_TIMEZONE fixes one for everyone.
 */
function zoneHeader(): Record<string, string> {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz ? { "X-Time-Zone": tz } : {};
  } catch {
    return {};
  }
}

/** Tiny fetch wrapper: same-origin /api (proxied to Nest), sends the cookie, parses errors. */
export async function api<T = unknown>(path: string, opts: Options = {}): Promise<T> {
  const res = await fetch(buildUrl(path, opts.query), {
    method: opts.method ?? "GET",
    credentials: "include",
    headers: { ...zoneHeader(), ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  if (res.ok) {
    return (res.status === 204 ? undefined : await res.json()) as T;
  }
  throw await toApiError(res, path);
}

/** GET a file (CSV export). Same error handling as api(); returns the blob plus the server's file name. */
export async function apiDownload(path: string, query?: Query): Promise<{ blob: Blob; filename: string; truncated: boolean }> {
  const res = await fetch(buildUrl(path, query), { credentials: "include", headers: zoneHeader() });
  if (!res.ok) throw await toApiError(res, path);
  const filename = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? "export.csv";
  return { blob: await res.blob(), filename, truncated: res.headers.get("X-Export-Truncated") === "true" };
}
