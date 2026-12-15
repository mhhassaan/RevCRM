import type { ReactElement, ReactNode } from "react";

interface Props<T extends string> {
  options: {
    value: T;
    label: ReactNode;
    /** Wrap this option's button, e.g. in a <Popover> (the button is the trigger). */
    wrap?: (button: ReactElement<Record<string, unknown>>) => ReactElement;
  }[];
  value: T;
  onChange: (value: T) => void;
  "aria-label": string;
  size?: "sm" | "lg";
  className?: string;
}

/** Pill-shaped segmented control (date ranges, view switches). Buttons use aria-pressed. */
export function Segmented<T extends string>({ options, value, onChange, size = "sm", className = "", ...rest }: Props<T>) {
  const dims = size === "lg" ? "h-[26px] px-[11px] text-sm" : "h-[22px] px-2 text-xs";
  return (
    <div role="group" aria-label={rest["aria-label"]} className={`inline-flex gap-px rounded-md bg-slate-100 p-0.5 ${className}`}>
      {options.map((o) => {
        const on = o.value === value;
        const button = (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={`press inline-flex items-center gap-1 rounded ${dims} ${on ? "bg-white font-medium text-slate-900 shadow-seg" : "text-slate-500 hover:text-slate-900"}`}
          >
            {o.label}
          </button>
        );
        return o.wrap ? <span key={o.value} className="contents">{o.wrap(button)}</span> : button;
      })}
    </div>
  );
}
