import type { ReactNode } from "react";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { Icon } from "./Icon";

interface Props {
  title?: string;
  /** Optional small leading icon in the header. */
  icon?: IconDefinition;
  /** Right side of the header: a count, a link, a button. */
  actions?: ReactNode;
  /** Remove body padding (tables and lists that run edge to edge). */
  flush?: boolean;
  children: ReactNode;
  className?: string;
}

/** White panel with a hairline border and an optional header row. */
export function Card({ title, icon, actions, flush, children, className = "" }: Props) {
  return (
    <section className={`overflow-hidden rounded-lg border border-slate-200 bg-white ${className}`}>
      {(title || actions) && (
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-3.5 py-2.5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            {icon && <Icon icon={icon} className="text-slate-400" />}
            {title}
          </h2>
          {actions && <div className="flex items-center gap-2 text-xs text-slate-500">{actions}</div>}
        </div>
      )}
      <div className={flush ? "" : "p-3.5"}>{children}</div>
    </section>
  );
}
