import type { ReactNode } from "react";

interface Props<T extends string> {
  tabs: { value: T; label: string; count?: number }[];
  value: T;
  onChange: (value: T) => void;
  "aria-label": string;
  /** Right-aligned slot in the tab row (buttons, hints). */
  actions?: ReactNode;
  className?: string;
}

/** Underline tabs. Arrow keys move between tabs. */
export function Tabs<T extends string>({ tabs, value, onChange, actions, className = "", ...rest }: Props<T>) {
  function onKey(e: React.KeyboardEvent, i: number) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = tabs[(i + step + tabs.length) % tabs.length];
    onChange(next.value);
    (e.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="tab"]')[tabs.indexOf(next)])?.focus();
  }
  return (
    <div className={`flex items-center gap-0.5 border-b border-slate-200 ${className}`}>
      <div role="tablist" aria-label={rest["aria-label"]} className="flex gap-0.5">
        {tabs.map((t, i) => {
          const on = t.value === value;
          return (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={on}
              tabIndex={on ? 0 : -1}
              onClick={() => onChange(t.value)}
              onKeyDown={(e) => onKey(e, i)}
              className={`relative h-[34px] px-2.5 font-medium transition-colors duration-100 ${on ? "text-slate-900 after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded after:bg-slate-900" : "text-slate-500 hover:text-slate-900"}`}
            >
              {t.label}
              {t.count !== undefined && <span className="ml-1 font-normal text-slate-400">{t.count}</span>}
            </button>
          );
        })}
      </div>
      {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
    </div>
  );
}
