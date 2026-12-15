import type { ReactNode } from "react";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { Icon } from "@/components/ui/Icon";

/** One "label: value" row in an info panel, with an optional leading icon. Shows a dash for empty values. */
export function InfoRow({ label, icon, children }: { label: string; icon?: IconDefinition; children?: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2 text-sm">
      <dt className="flex items-center gap-2 text-slate-500">
        {icon && <Icon icon={icon} fixedWidth className="text-slate-400" />}
        {label}
      </dt>
      <dd className="text-right text-slate-900">{children || <span className="text-slate-400">-</span>}</dd>
    </div>
  );
}

/** Grid of small label-over-value facts between hairlines (detail headers). */
export function Facts({ children, cols = 3 }: { children: ReactNode; cols?: 3 | 4 }) {
  return (
    <dl className={`my-4 grid gap-x-3 gap-y-3 border-y border-slate-200 py-3 ${cols === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2 sm:grid-cols-3"}`}>
      {children}
    </dl>
  );
}

export function Fact({ label, warn, wide, children }: { label: string; warn?: boolean; wide?: boolean; children?: ReactNode }) {
  return (
    <div className={`min-w-0 ${wide ? "sm:col-span-2" : ""}`}>
      <dt className="text-[11.5px] text-slate-500">{label}</dt>
      <dd className={`mt-px truncate font-medium ${warn ? "text-warn" : "text-slate-900"}`}>{children || <span className="font-normal text-slate-400">None</span>}</dd>
    </div>
  );
}
