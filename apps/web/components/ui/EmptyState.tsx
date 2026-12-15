import type { ReactNode } from "react";
import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { Icon } from "./Icon";

/** Quiet "nothing here" block, optionally with an action button. */
export function EmptyState({ title, hint, action, icon }: { title: string; hint?: string; action?: ReactNode; icon?: IconDefinition }) {
  return (
    <div className="px-4 py-7 text-center text-slate-500">
      {icon && <Icon icon={icon} className="mb-2 text-xl text-slate-300" />}
      <p className="font-semibold text-slate-900">{title}</p>
      {hint && <p className="mt-0.5">{hint}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

/** Simple loading placeholder used while a request is in flight. */
export function Loading({ label = "Loading..." }: { label?: string }) {
  return <p role="status" className="py-6 text-center text-sm text-slate-500">{label}</p>;
}
