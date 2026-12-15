"use client";
import { useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

// Module-level "warm" flag: after one tooltip showed, neighbours open instantly until the pointer rests.
let warm = false;
let coolTimer: ReturnType<typeof setTimeout> | undefined;

interface Props {
  content: ReactNode;
  side?: "right" | "bottom";
  /** Turn the tooltip off (e.g. sidebar labels while the sidebar is expanded). */
  disabled?: boolean;
  children: ReactNode;
}

/** Wraps one element. 400ms delay on the first hover, instant on neighbours; also shows on keyboard focus. */
export function Tooltip({ content, side = "bottom", disabled, children }: Props) {
  const wrap = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  function show() {
    const el = wrap.current?.firstElementChild as HTMLElement | null;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos(side === "right" ? { left: r.right + 8, top: r.top + r.height / 2 } : { left: r.left + r.width / 2, top: r.bottom + 6 });
  }
  function hide() {
    clearTimeout(timer.current);
    setPos(null);
    clearTimeout(coolTimer);
    coolTimer = setTimeout(() => { warm = false; }, 300);
  }
  function enter(e: React.PointerEvent) {
    if (disabled || e.pointerType === "touch") return;
    clearTimeout(timer.current);
    clearTimeout(coolTimer);
    if (warm) show();
    else timer.current = setTimeout(() => { warm = true; show(); }, 400);
  }

  return (
    <span
      ref={wrap}
      className="contents"
      onPointerEnter={enter}
      onPointerLeave={hide}
      onPointerDown={hide}
      onFocus={() => { if (!disabled) show(); }}
      onBlur={hide}
    >
      {children}
      {pos && !disabled &&
        createPortal(
          <div
            role="tooltip"
            style={{ left: pos.left, top: pos.top }}
            className={`pointer-events-none fixed z-80 max-w-70 whitespace-nowrap rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white ${side === "right" ? "-translate-y-1/2" : "-translate-x-1/2"}`}
          >
            {content}
          </div>,
          document.body,
        )}
    </span>
  );
}
