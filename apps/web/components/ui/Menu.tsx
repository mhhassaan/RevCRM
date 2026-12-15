"use client";
import type { ReactElement, ReactNode } from "react";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { faCheck } from "@fortawesome/free-solid-svg-icons";
import { Icon } from "./Icon";
import { Popover } from "./Popover";

export interface MenuItem {
  label: ReactNode;
  icon?: IconDefinition;
  onSelect: () => void;
  checked?: boolean;
  danger?: boolean;
  disabled?: boolean;
}

interface Props {
  trigger: ReactElement<Record<string, unknown>>;
  items: MenuItem[];
  /** Optional block above the items (name + role, etc.). */
  header?: ReactNode;
  side?: "bottom" | "top" | "right";
  align?: "left" | "right";
  className?: string;
}

/** Dropdown menu: arrow keys / Home / End move, Enter picks, Escape closes. Opens from its trigger. */
export function Menu({ trigger, items, header, side, align, className }: Props) {
  return (
    <Popover trigger={trigger} side={side} align={align} role="menu" className={className}>
      {({ close }) => (
        <div
          onKeyDown={(e) => {
            const btns = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]:not(:disabled)'));
            const i = btns.indexOf(document.activeElement as HTMLButtonElement);
            const go = (n: number) => { e.preventDefault(); btns[(n + btns.length) % btns.length]?.focus(); };
            if (e.key === "ArrowDown") go(i + 1);
            else if (e.key === "ArrowUp") go(i - 1);
            else if (e.key === "Home") go(0);
            else if (e.key === "End") go(btns.length - 1);
          }}
        >
          {header && <div className="mb-1 border-b border-slate-200 px-2 pb-2 pt-1.5">{header}</div>}
          {items.map((it, i) => (
            <button
              key={i}
              type="button"
              role={it.checked === undefined ? "menuitem" : "menuitemradio"}
              aria-checked={it.checked}
              disabled={it.disabled}
              onClick={() => { close(); it.onSelect(); }}
              className={`flex w-full items-center gap-2 rounded-[5px] px-2 py-1.5 text-left text-sm focus-visible:bg-slate-100 focus-visible:outline-none enabled:hover:bg-slate-100 disabled:opacity-50 ${it.danger ? "text-rose-700" : "text-slate-900"}`}
            >
              {it.icon && <Icon icon={it.icon} className="w-4 text-slate-500" />}
              {it.label}
              {it.checked && <Icon icon={faCheck} className="ml-auto text-indigo-600" />}
            </button>
          ))}
        </div>
      )}
    </Popover>
  );
}
