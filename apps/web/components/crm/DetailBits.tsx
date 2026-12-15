import type { ReactNode } from "react";

/** One "label: value" row in an info panel. Shows a dash for empty values. */
export function InfoRow({ label, children }: { label: string; children?: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right text-slate-900">{children || <span className="text-slate-400">-</span>}</dd>
    </div>
  );
}
