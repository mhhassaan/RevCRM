import type { ReactNode } from "react";

/** Standard padded scrolling page body for non master-detail screens (dashboard, tasks, users). */
export function Page({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`h-full overflow-auto px-5 pb-16 pt-4 ${className}`}>{children}</div>;
}
