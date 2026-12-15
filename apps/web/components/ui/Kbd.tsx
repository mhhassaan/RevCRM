import type { ReactNode } from "react";

/** Keyboard key hint, e.g. <Kbd>Ctrl K</Kbd>. */
export function Kbd({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <kbd className={`whitespace-nowrap rounded border border-b-2 border-slate-200 bg-white px-[5px] py-0.5 font-mono text-[10.5px] leading-none text-slate-500 ${className}`}>
      {children}
    </kbd>
  );
}
