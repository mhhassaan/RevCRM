"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { faBell } from "@fortawesome/free-solid-svg-icons";
import { api } from "@/lib/api";
import { formatRelative } from "@/lib/format";
import type { AppNotification, Paginated } from "@/lib/types";
import { Icon, Popover, Skeleton } from "@/components/ui";

const POLL_MS = 60_000;

/** Where a notification leads: the lead or deal page, or the task list. */
export function notificationHref(n: Pick<AppNotification, "leadId" | "dealId" | "taskId">): string {
  if (n.dealId) return `/deals/${n.dealId}`;
  if (n.leadId) return `/leads/${n.leadId}`;
  return "/tasks";
}

/** Bell in the top bar: unread count (polled every minute and on window focus) and the latest 10. */
export function NotificationBell() {
  const router = useRouter();
  const [count, setCount] = useState(0);
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);

  const loadCount = useCallback(() => {
    api<{ count: number }>("/notifications/unread-count").then((r) => setCount(r.count)).catch(() => {});
  }, []);
  const loadItems = useCallback(() => {
    api<Paginated<AppNotification>>("/notifications", { query: { pageSize: 10 } })
      .then((r) => { setItems(r.data); setFailed(false); })
      .catch(() => setFailed(true));
  }, []);

  useEffect(() => {
    loadCount();
    const timer = setInterval(() => { if (document.visibilityState === "visible") loadCount(); }, POLL_MS);
    const onFocus = () => loadCount();
    window.addEventListener("focus", onFocus);
    return () => { clearInterval(timer); window.removeEventListener("focus", onFocus); };
  }, [loadCount]);

  // Refresh the list whenever it is opened (and keep it fresh while open)
  useEffect(() => {
    if (!open) return;
    loadItems();
    loadCount();
  }, [open, loadItems, loadCount]);

  async function markAll() {
    const prev = items;
    setItems((l) => l && l.map((n) => (n.readAt ? n : { ...n, readAt: new Date().toISOString() })));
    setCount(0);
    try { await api("/notifications/read-all", { method: "POST" }); } catch { setItems(prev); loadCount(); }
  }

  async function openItem(n: AppNotification, close: () => void) {
    close();
    router.push(notificationHref(n));
    if (!n.readAt) {
      setItems((l) => l && l.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)));
      setCount((c) => Math.max(0, c - 1));
      try { await api(`/notifications/${n.id}/read`, { method: "PATCH" }); } catch { loadCount(); }
    }
  }

  const label = count > 0 ? `Notifications, ${count} unread` : "Notifications";

  return (
    <Popover
      side="bottom"
      align="right"
      onOpenChange={setOpen}
      autoFocus={false}
      className="w-[360px] p-0"
      trigger={
        <button
          type="button"
          aria-label={label}
          className="press relative flex size-[30px] items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
        >
          <Icon icon={faBell} className="text-sm" />
          {count > 0 && (
            <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-slate-800 px-1 text-center text-[10px] font-semibold leading-4 text-white tabular-nums">
              {count > 99 ? "99+" : count}
            </span>
          )}
        </button>
      }
    >
      {({ close }) => (
        <div>
          <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2">
            <h2 className="text-sm font-semibold text-slate-900">Notifications</h2>
            <button
              type="button"
              onClick={markAll}
              disabled={count === 0}
              className="press rounded text-xs font-medium text-indigo-600 hover:text-indigo-700 disabled:text-slate-400"
            >
              Mark all read
            </button>
          </div>
          <div className="max-h-[420px] overflow-auto">
            {items === null && !failed && (
              <div className="space-y-3 p-3" role="status" aria-label="Loading notifications">
                {[0, 1, 2].map((i) => <Skeleton key={i} className="h-8 w-full" />)}
              </div>
            )}
            {failed && items === null && (
              <p className="px-4 py-8 text-center text-sm text-slate-500">
                Could not load notifications.{" "}
                <button type="button" onClick={loadItems} className="font-medium text-indigo-600 hover:text-indigo-700">Try again</button>
              </p>
            )}
            {items && items.length === 0 && <p className="px-4 py-8 text-center text-sm text-slate-500">You&apos;re all caught up</p>}
            {items && items.length > 0 && (
              <ul>
                {items.map((n) => (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => openItem(n, close)}
                      className="flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-slate-50 focus-visible:bg-slate-50"
                    >
                      <span aria-hidden className={`mt-1.5 size-1.5 shrink-0 rounded-full ${n.readAt ? "bg-transparent" : "bg-indigo-500"}`} />
                      <span className="min-w-0 flex-1">
                        <span className={`block text-sm leading-snug ${n.readAt ? "text-slate-600" : "font-medium text-slate-900"}`}>
                          {n.title}
                          {!n.readAt && <span className="sr-only"> (unread)</span>}
                        </span>
                        <span className="mt-0.5 block text-xs text-slate-400">
                          {n.actor ? `${n.actor.name}, ` : ""}{formatRelative(n.createdAt)}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </Popover>
  );
}
