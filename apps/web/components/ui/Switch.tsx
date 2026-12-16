"use client";

interface Props {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Accessible name. Required: the switch has no visible text of its own. */
  label: string;
  disabled?: boolean;
  className?: string;
}

/**
 * On/off switch (role="switch"). A real button, so Space and Enter toggle it and it is in the tab order.
 * The knob slides with a short ease-out and does not overshoot; reduced motion removes the slide.
 */
export function Switch({ checked, onChange, label, disabled, className = "" }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`press relative inline-flex h-[18px] w-8 shrink-0 items-center rounded-full border transition-[background-color,border-color] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none ${
        checked ? "border-indigo-600 bg-indigo-600" : "border-slate-300 bg-slate-200"
      } ${className}`}
    >
      <span
        aria-hidden
        className={`absolute left-[1px] top-[1px] size-3.5 rounded-full bg-white shadow-[0_1px_2px_rgba(15,23,42,0.35)] transition-transform duration-150 ease-out motion-reduce:transition-none ${
          checked ? "translate-x-3.5" : "translate-x-0"
        }`}
      />
    </button>
  );
}
