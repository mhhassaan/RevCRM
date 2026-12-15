"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

interface Props {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Tailwind max-width class; forms use a wider dialog */
  widthClass?: string;
}

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/** Centred dialog: scales in from 97%, traps Tab, closes on Escape / backdrop, restores focus. */
export function Modal({ open, title, onClose, children, widthClass = "max-w-md" }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });

  useEffect(() => {
    if (!open) return;
    const back = document.activeElement as HTMLElement | null;
    const el = ref.current;
    // Focus the first field (or the dialog itself) unless a child already took focus
    if (el && !el.contains(document.activeElement)) (el.querySelector<HTMLElement>("input, select, textarea") ?? el).focus();
    return () => { if (back && document.body.contains(back)) back.focus(); };
  }, [open]);

  if (!open) return null;
  return createPortal(
    <div
      className="fixed inset-0 z-95 flex animate-fade items-center justify-center bg-slate-900/40 p-4 motion-reduce:animate-none"
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === "Escape") { e.stopPropagation(); onClose(); return; }
          if (e.key !== "Tab") return;
          const f = Array.from(ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
          if (!f.length) return;
          const first = f[0], last = f[f.length - 1];
          if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }}
        className={`max-h-[calc(100vh-48px)] w-full animate-dialog overflow-y-auto rounded-[10px] bg-white p-[18px] shadow-dialog outline-none motion-reduce:animate-none ${widthClass}`}
      >
        <h2 id={titleId} className="mb-3 text-base font-semibold text-slate-900">{title}</h2>
        {children}
      </div>
    </div>,
    document.body,
  );
}
