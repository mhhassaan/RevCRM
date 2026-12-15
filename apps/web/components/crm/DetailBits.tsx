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
