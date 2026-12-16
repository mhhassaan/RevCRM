"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import type { Paginated, Task, User } from "@/lib/types";
import {
  faAddressBook, faBuilding, faBullseye, faChevronLeft, faChevronRight, faGaugeHigh, faHandshake, faListCheck,
  faKey, faMagnifyingGlass, faGears, faRightFromBracket, faUserGear, type IconDefinition,
} from "@fortawesome/free-solid-svg-icons";
import { Icon, Kbd, Menu, Tooltip } from "@/components/ui";
import { initials } from "@/lib/format";
import { Logo } from "@/components/Logo";
import { CommandPalette } from "@/components/CommandPalette";
import { NotificationBell } from "@/components/NotificationBell";
import { ChangePasswordModal } from "@/components/ChangePasswordModal";

const UserContext = createContext<User | null>(null);
/** Current signed-in user (only valid inside the app shell). */
export const useCurrentUser = () => useContext(UserContext) as User;

interface ShellApi {
  /** Elements inside the top bar that <PageHeader> portals into. */
  titleEl: HTMLElement | null;
  actionsEl: HTMLElement | null;
  openPalette: () => void;
}
const ShellContext = createContext<ShellApi>({ titleEl: null, actionsEl: null, openPalette: () => {} });
export const useShell = () => useContext(ShellContext);

export const NAV: { href: string; label: string; icon: IconDefinition; adminOnly?: boolean }[] = [
  { href: "/dashboard", label: "Dashboard", icon: faGaugeHigh },
  { href: "/leads", label: "Leads", icon: faBullseye },
  { href: "/deals", label: "Deals", icon: faHandshake },
  { href: "/tasks", label: "Tasks", icon: faListCheck },
  { href: "/contacts", label: "Contacts", icon: faAddressBook },
  { href: "/companies", label: "Companies", icon: faBuilding },
  { href: "/users", label: "Users", icon: faUserGear, adminOnly: true },
  { href: "/automations", label: "Automations", icon: faGears, adminOnly: true },
];

const ROLE_LABEL = { ADMIN: "Admin", SALES_REP: "Sales rep" } as const;

const STORAGE_KEY = "revcrm-sidebar";

function readCollapsed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v !== null) return v === "1";
  } catch { /* storage blocked */ }
  return window.innerWidth < 1280;
}

const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.matches("input, textarea, select") || t.isContentEditable);

export function AppShell({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [overdue, setOverdue] = useState(0);
  // The shell only renders its real content after the user loads on the client, so reading
  // localStorage here cannot cause a hydration mismatch, and the first paint already has the right width.
  const [collapsed, setCollapsedState] = useState(readCollapsed);
  const [animate, setAnimate] = useState(false); // width transition only for clicks, not the `[` key
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [titleEl, setTitleEl] = useState<HTMLElement | null>(null);
  const [actionsEl, setActionsEl] = useState<HTMLElement | null>(null);
  const pathname = usePathname();
  const router = useRouter();

  // Load the signed-in user once; api() redirects to /login on 401
  useEffect(() => {
    api<User>("/auth/me").then(setUser).catch(() => {});
  }, []);

  // Overdue tasks badge: refetch on navigation and when a page reports a task change
  const loadOverdue = useCallback(() => {
    api<Paginated<Task>>("/tasks", { query: { view: "overdue", pageSize: 1 } })
      .then((r) => setOverdue(r.meta.total))
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!user) return;
    loadOverdue();
    window.addEventListener("crm:tasks-changed", loadOverdue);
    return () => window.removeEventListener("crm:tasks-changed", loadOverdue);
  }, [user, pathname, loadOverdue]);

  const setCollapsed = useCallback((c: boolean, viaClick: boolean) => {
    setAnimate(viaClick);
    setCollapsedState(c);
    try { localStorage.setItem(STORAGE_KEY, c ? "1" : "0"); } catch { /* storage blocked */ }
  }, []);

  // Global keys: Ctrl/Cmd+K palette, `[` sidebar
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
        return;
      }
      if (e.key === "[" && !e.ctrlKey && !e.metaKey && !e.altKey && !isTyping(e.target) && !document.querySelector('[aria-modal="true"]')) {
        e.preventDefault();
        setCollapsed(!collapsed, false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [collapsed, setCollapsed]);

  const logout = useCallback(async () => {
    await api("/auth/logout", { method: "POST" });
    router.replace("/login");
  }, [router]);

  const openPalette = useCallback(() => setPaletteOpen(true), []);

  if (!user) return <div className="p-8 text-sm text-slate-500" role="status">Loading...</div>;

  const toggleLabel = collapsed ? "Expand sidebar" : "Collapse sidebar";
  const lab = `whitespace-nowrap transition-opacity duration-100 ease-out motion-reduce:transition-none ${collapsed ? "pointer-events-none opacity-0" : "opacity-100"}`;

  return (
    <UserContext.Provider value={user}>
      <ShellContext.Provider value={{ titleEl, actionsEl, openPalette }}>
        <div className="flex h-screen overflow-hidden">
          <nav
            aria-label="Main"
            className={`flex shrink-0 flex-col gap-0.5 overflow-hidden bg-rail px-2 py-2.5 text-slate-600 ${collapsed ? "w-15" : "w-58"} ${animate ? "transition-[width] duration-200 ease-out motion-reduce:transition-none" : ""}`}
          >
            <Link href="/dashboard" aria-label="RevCRM home" className="mb-2 flex h-10 items-center gap-2.5 whitespace-nowrap rounded-lg pl-1.5">
              <Logo wordmark={false} />
              <span className={`text-[15px] font-semibold tracking-[-0.02em] text-slate-900 ${lab}`}>RevCRM</span>
            </Link>

            <div className="flex min-h-0 flex-1 flex-col gap-0.5">
              {NAV.filter((n) => !n.adminOnly || user.role === "ADMIN").map((n) => {
                const active = pathname === n.href || pathname.startsWith(`${n.href}/`);
                const badge = n.href === "/tasks" && overdue > 0;
                return (
                  <Tooltip key={n.href} content={n.label} side="right" disabled={!collapsed}>
                    <Link
                      href={n.href}
                      aria-label={badge ? `${n.label}, ${overdue} overdue` : n.label}
                      aria-current={active ? "page" : undefined}
                      className={`press relative flex h-9 items-center gap-2.5 whitespace-nowrap rounded-lg px-3 text-sm font-medium focus-visible:outline-indigo-600 ${
                        active ? "bg-white text-slate-900 shadow-seg" : "text-slate-600 hover:bg-slate-900/5"
                      }`}
                    >
                      <Icon icon={n.icon} fixedWidth className="shrink-0 text-base" />
                      <span className={`flex-1 truncate ${lab}`}>{n.label}</span>
                      {badge && (
                        <span
                          aria-hidden
                          className={`grid place-items-center rounded-full bg-white font-semibold text-slate-700 ${
                            collapsed ? "absolute right-0.5 top-0.5 h-4 min-w-4 px-1 text-[10px]" : "h-[18px] min-w-[18px] px-[5px] text-[11px]"
                          }`}
                        >
                          {overdue}
                        </span>
                      )}
                    </Link>
                  </Tooltip>
                );
              })}
            </div>

            <div className="flex flex-col gap-0.5">
              <Tooltip content={`${user.name}, ${ROLE_LABEL[user.role]}`} side="right" disabled={!collapsed}>
                <Menu
                    side="right"
                    header={<><b className="block font-semibold text-slate-900">{user.name}</b><span className="text-xs text-slate-500">{ROLE_LABEL[user.role]}, {user.email}</span></>}
                    items={[
                      { label: "Change password", icon: faKey, onSelect: () => setChangingPassword(true) },
                      { label: "Sign out", icon: faRightFromBracket, onSelect: logout },
                    ]}
                    trigger={
                      <button type="button" aria-label="Account menu" className="press flex h-11 w-full items-center gap-2.5 rounded-lg px-2 text-left hover:bg-slate-900/5">
                        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-indigo-200 text-[11px] font-semibold text-indigo-900">{initials(user.name)}</span>
                        <span className={`min-w-0 flex-1 leading-tight ${lab}`}>
                          <b className="block truncate font-semibold text-slate-900">{user.name}</b>
                          <span className="block text-xs text-slate-500">{ROLE_LABEL[user.role]}</span>
                        </span>
                      </button>
                    }
                />
              </Tooltip>
              <Tooltip content={toggleLabel} side="right" disabled={!collapsed}>
                <button
                  type="button"
                  aria-label={toggleLabel}
                  aria-expanded={!collapsed}
                  onClick={() => setCollapsed(!collapsed, true)}
                  className="press flex h-9 w-full items-center gap-2.5 whitespace-nowrap rounded-lg px-3 text-sm font-medium hover:bg-slate-900/5"
                >
                  <Icon icon={collapsed ? faChevronRight : faChevronLeft} fixedWidth className="shrink-0 text-base" />
                  <span className={`flex-1 text-left ${lab}`}>Collapse</span>
                  <Kbd className={`border-current bg-transparent text-slate-500 opacity-80 ${lab}`}>[</Kbd>
                </button>
              </Tooltip>
            </div>
          </nav>

          <div className="flex min-w-0 flex-1 flex-col">
            <header className="flex h-12 shrink-0 items-center gap-4 border-b border-slate-200 bg-white px-4">
              <h1 ref={setTitleEl} className="min-w-[92px] text-[15px] font-semibold tracking-[-0.02em]" />
              <button
                type="button"
                onClick={openPalette}
                aria-label="Open command palette"
                className="press flex h-[30px] w-[360px] min-w-0 max-w-full items-center gap-2 rounded-md border border-slate-200 bg-app pl-2.5 pr-1.5 text-left text-slate-400 hover:border-slate-300 hover:bg-white 2xl:w-[400px] max-[1320px]:w-[280px]"
              >
                <Icon icon={faMagnifyingGlass} className="text-xs" />
                <span className="flex-1 truncate">Search or jump to</span>
                <Kbd>Ctrl K</Kbd>
              </button>
              <div ref={setActionsEl} className="ml-auto flex items-center gap-2" />
              <NotificationBell />
            </header>
            <main className="relative min-h-0 flex-1 overflow-auto">{children}</main>
          </div>
        </div>
        <ChangePasswordModal open={changingPassword} onClose={() => setChangingPassword(false)} />
        {paletteOpen && <CommandPalette user={user} onClose={() => setPaletteOpen(false)} onToggleSidebar={() => setCollapsed(!collapsed, false)} collapsed={collapsed} onSignOut={logout} />}
      </ShellContext.Provider>
    </UserContext.Provider>
  );
}
