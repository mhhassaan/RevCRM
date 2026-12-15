"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import type { User } from "@/lib/types";
import {
  faAddressBook, faBuilding, faBullseye, faGaugeHigh, faHandshake, faListCheck, faRightFromBracket, faUsers, faCircleUser,
  type IconDefinition,
} from "@fortawesome/free-solid-svg-icons";
import { Badge, Button, Icon } from "@/components/ui";
import { Logo } from "@/components/Logo";

const UserContext = createContext<User | null>(null);
/** Current signed-in user (only valid inside the app shell). */
export const useCurrentUser = () => useContext(UserContext) as User;

const NAV: { href: string; label: string; icon: IconDefinition; adminOnly?: boolean }[] = [
  { href: "/dashboard", label: "Dashboard", icon: faGaugeHigh },
  { href: "/leads", label: "Leads", icon: faBullseye },
  { href: "/companies", label: "Companies", icon: faBuilding },
  { href: "/contacts", label: "Contacts", icon: faAddressBook },
  { href: "/deals", label: "Deals", icon: faHandshake },
  { href: "/tasks", label: "Tasks", icon: faListCheck },
  { href: "/users", label: "Users", icon: faUsers, adminOnly: true },
];

export function AppShell({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const pathname = usePathname();
  const router = useRouter();

  // Load the signed-in user once; api() redirects to /login on 401
  useEffect(() => {
    api<User>("/auth/me").then(setUser).catch(() => {});
  }, []);

  async function logout() {
    await api("/auth/logout", { method: "POST" });
    router.replace("/login");
  }

  if (!user) return <div className="p-8 text-sm text-slate-500">Loading...</div>;

  return (
    <UserContext.Provider value={user}>
      <div className="flex min-h-screen">
        <aside className="w-56 shrink-0 border-r border-slate-200 bg-white">
          <div className="px-5 py-5"><Link href="/dashboard" aria-label="RevCRM home"><Logo /></Link></div>
          <nav className="space-y-1 px-3">
            {NAV.filter((n) => !n.adminOnly || user.role === "ADMIN").map((n) => {
              const active = pathname.startsWith(n.href);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium ${
                    active ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <Icon icon={n.icon} fixedWidth className={active ? "text-indigo-600" : "text-slate-400"} />
                  {n.label}
                </Link>
              );
            })}
          </nav>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex items-center justify-end gap-3 border-b border-slate-200 bg-white px-6 py-3">
            <span className="flex items-center gap-2 text-sm text-slate-700">
              <Icon icon={faCircleUser} className="text-lg text-slate-400" />
              {user.name}
            </span>
            <Badge tone={user.role === "ADMIN" ? "purple" : "blue"}>{user.role === "ADMIN" ? "Admin" : "Sales rep"}</Badge>
            <Button variant="secondary" size="sm" icon={faRightFromBracket} onClick={logout}>
              Log out
            </Button>
          </header>
          <main className="flex-1 p-6">{children}</main>
        </div>
      </div>
    </UserContext.Provider>
  );
}
