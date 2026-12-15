import type { ReactNode } from "react";
import { faInbox, type IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { Icon } from "./Icon";

/** Friendly "nothing here" box, optionally with an action button. */
export function EmptyState({ title, hint, action, icon = faInbox }: { title: string; hint?: string; action?: ReactNode; icon?: IconDefinition }) {
  return (
    <div className="rounded-lg border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
      <Icon icon={icon} className="mb-2 text-2xl text-slate-300" />
      <p className="text-sm font-medium text-slate-900">{title}</p>
      {hint && <p className="mt-1 text-sm text-slate-500">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Simple loading placeholder used while a request is in flight. */
export function Loading({ label = "Loading..." }: { label?: string }) {
  return <p className="py-6 text-center text-sm text-slate-500">{label}</p>;
}
