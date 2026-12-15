"use client";
import { cloneElement, useCallback, useEffect, useId, useState, type ReactElement, type ReactNode } from "react";
import { createPortal } from "react-dom";

type Side = "bottom" | "top" | "right";
type Align = "left" | "right";

interface Props {
  /** The trigger element (a <button>). It receives ref, onClick and aria props. */
  trigger: ReactElement<Record<string, unknown>>;
  children: (api: { close: () => void }) => ReactNode;
  side?: Side;
  align?: Align;
  role?: "menu" | "dialog";
  className?: string;
  /** Called on open/close, e.g. to reset a form. */
  onOpenChange?: (open: boolean) => void;
  /** Move focus into the popover on open (default true). */
  autoFocus?: boolean;
}

/**
 * Floating layer anchored to its trigger. Scales from the trigger corner (origin-aware),
 * closes on Escape / outside press / Tab and gives focus back to the trigger.
 */
export function Popover({ trigger, children, side = "bottom", align = "left", role = "dialog", className = "", onOpenChange, autoFocus = true }: Props) {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);
  const id = useId();

  const setOpenState = useCallback((v: boolean) => { setOpen(v); onOpenChange?.(v); }, [onOpenChange]);
  const close = useCallback((restore = true) => {
    setOpenState(false);
    if (restore) anchor?.focus();
  }, [setOpenState, anchor]);

  // Position the layer next to the trigger as soon as it mounts (ref callback: before paint, no extra render)
  const place = useCallback((layer: HTMLDivElement | null) => {
    setLayer(layer);
    if (!layer || !anchor) return;
    const r = anchor.getBoundingClientRect();
    const w = layer.offsetWidth, h = layer.offsetHeight;
    let left: number, top: number, origin: string;
    if (side === "right") {
      left = r.right + 8;
      top = Math.max(8, Math.min(r.top, innerHeight - h - 8));
      origin = "left bottom";
    } else {
      const up = side === "top" || r.bottom + h + 8 > innerHeight;
      left = align === "right" ? Math.max(8, r.right - w) : Math.max(8, Math.min(r.left, innerWidth - w - 8));
      top = up ? r.top - h - 6 : r.bottom + 6;
      origin = `${align} ${up ? "bottom" : "top"}`;
    }
    layer.style.left = `${left}px`;
    layer.style.top = `${top}px`;
    layer.style.transformOrigin = origin;
    if (autoFocus) {
      layer.querySelector<HTMLElement>('[aria-checked="true"], [role^="menuitem"], input, select, textarea, button')?.focus();
    }
  }, [anchor, side, align, autoFocus]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (layer?.contains(t) || anchor?.contains(t)) return;
      setOpenState(false);
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [open, layer, anchor, setOpenState]);

  const t = cloneElement(trigger, {
    ref: setAnchor,
    "aria-haspopup": role,
    "aria-expanded": open,
    "aria-controls": open ? id : undefined,
    onClick: (e: React.MouseEvent) => {
      (trigger.props.onClick as ((e: React.MouseEvent) => void) | undefined)?.(e);
      if (open) close(); else setOpenState(true);
    },
  });

  return (
    <>
      {t}
      {open &&
        createPortal(
          <div
            ref={place}
            id={id}
            role={role}
            onKeyDown={(e) => {
              if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
              else if (e.key === "Tab" && role === "menu") close();
            }}
            className={`fixed z-70 min-w-[170px] animate-pop rounded-lg border border-slate-200 bg-white p-1 shadow-menu motion-reduce:animate-none ${className}`}
          >
            {children({ close })}
          </div>,
          document.body,
        )}
    </>
  );
}
