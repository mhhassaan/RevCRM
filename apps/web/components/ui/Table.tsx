import type { ReactNode } from "react";

// Thin styled wrappers so every list page looks the same.
export function Table({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
      <table className="min-w-full divide-y divide-slate-200 text-sm">{children}</table>
    </div>
  );
}
export const THead = ({ children }: { children: ReactNode }) => (
  <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">{children}</thead>
);
export const TBody = ({ children }: { children: ReactNode }) => (
  <tbody className="divide-y divide-slate-100">{children}</tbody>
);
export const Th = ({ children, className = "" }: { children?: ReactNode; className?: string }) => (
  <th className={`px-4 py-3 ${className}`}>{children}</th>
);
export const Td = ({ children, className = "" }: { children?: ReactNode; className?: string }) => (
  <td className={`px-4 py-3 text-slate-700 ${className}`}>{children}</td>
);
