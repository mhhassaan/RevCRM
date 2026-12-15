"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import type { User } from "@/lib/types";
import { Badge, Button } from "@/components/ui";

const UserContext = createContext<User | null>(null);
/** Current signed-in user (only valid inside the app shell). */
export const useCurrentUser = () => useContext(UserContext) as User;

const NAV = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/leads", label: "Leads" },
  { href: "/companies", label: "Companies" },
  { href: "/contacts", label: "Contacts" },
  { href: "/deals", label: "Deals" },
  { href: "/tasks", label: "Tasks" },
  { href: "/users", label: "Users", adminOnly: true },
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
          <div className="px-5 py-5 text-lg font-bold text-indigo-600">CRM</div>
          <nav className="space-y-1 px-3">
            {NAV.filter((n) => !n.adminOnly || user.role === "ADMIN").map((n) => {
              const active = pathname.startsWith(n.href);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  className={`block rounded-md px-3 py-2 text-sm font-medium ${
                    active ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {n.label}
                </Link>
              );
            })}
          </nav>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex items-center justify-end gap-3 border-b border-slate-200 bg-white px-6 py-3">
            <span className="text-sm text-slate-700">{user.name}</span>
            <Badge tone={user.role === "ADMIN" ? "purple" : "blue"}>{user.role === "ADMIN" ? "Admin" : "Sales rep"}</Badge>
            <Button variant="secondary" size="sm" onClick={logout}>
              Log out
            </Button>
          </header>
          <main className="flex-1 p-6">{children}</main>
        </div>
      </div>
    </UserContext.Provider>
  );
}
