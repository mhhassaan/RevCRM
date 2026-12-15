import type { HTMLAttributes, ReactNode, TdHTMLAttributes, ThHTMLAttributes } from "react";

/** Dense hairline table. The wrapper scrolls, so the header row stays sticky inside it. */
export function Table({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`overflow-auto rounded-lg border border-slate-200 bg-white ${className}`}>
      <table className="min-w-full border-collapse text-sm">{children}</table>
    </div>
  );
}
export const THead = ({ children }: { children: ReactNode }) => (
  <thead className="sticky top-0 z-10 bg-slate-50 text-left text-xs font-medium text-slate-500 shadow-[0_1px_0_#e2e8f0]">{children}</thead>
);
export const TBody = ({ children }: { children: ReactNode }) => <tbody className="[&>tr:last-child>td]:border-b-0">{children}</tbody>;

export const Th = ({ children, className = "", ...rest }: ThHTMLAttributes<HTMLTableCellElement>) => (
  <th {...rest} className={`whitespace-nowrap px-3 py-2 font-medium ${className}`}>{children}</th>
);
export const Td = ({ children, className = "", ...rest }: TdHTMLAttributes<HTMLTableCellElement>) => (
  <td {...rest} className={`h-9 border-b border-slate-100 px-3 py-1.5 text-slate-700 ${className}`}>{children}</td>
);

/** Table row; `onClick` makes it a clickable row, `selected` tints it. */
export function Tr({ selected, className = "", ...rest }: HTMLAttributes<HTMLTableRowElement> & { selected?: boolean }) {
  return (
    <tr
      {...rest}
      aria-selected={selected || undefined}
      className={`${rest.onClick ? "cursor-pointer" : ""} ${selected ? "bg-indigo-50" : "hover:bg-slate-50"} ${className}`}
    />
  );
}
