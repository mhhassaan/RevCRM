import type { ReactNode } from "react";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { Icon } from "./Icon";

export function Card({ title, icon, children, className = "" }: { title?: string; icon?: IconDefinition; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border border-slate-200 bg-white shadow-sm ${className}`}>
      {title && <h2 className="flex items-center gap-2 border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">
          {icon && <Icon icon={icon} className="text-slate-400" />}
          {title}
        </h2>}
      <div className="p-4">{children}</div>
    </section>
  );
}
