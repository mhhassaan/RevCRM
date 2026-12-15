"use client";
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";

interface ToastOptions {
  /** Optional action button, e.g. Undo. */
  action?: { label: string; onClick: () => void };
  /** Milliseconds before it dismisses itself (default 4000, 7000 with an action). */
  duration?: number;
}

interface ToastItem extends ToastOptions {
  id: number;
  message: string;
  leaving: boolean;
}

type ToastFn = (message: string, options?: ToastOptions) => void;
const ToastContext = createContext<ToastFn>(() => {});

/** `const toast = useToast(); toast("Lead saved")` or `toast("Task archived", { action: { label: "Undo", onClick } })`. */
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setItems((l) => l.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    setTimeout(() => setItems((l) => l.filter((t) => t.id !== id)), 200);
  }, []);

  const toast = useCallback<ToastFn>((message, options = {}) => {
    const id = nextId.current++;
    setItems((l) => [...l.slice(-3), { id, message, leaving: false, ...options }]);
    setTimeout(() => dismiss(id), options.duration ?? (options.action ? 7000 : 4000));
  }, [dismiss]);

  const value = useMemo(() => toast, [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-120 flex flex-col items-end gap-2">
        {items.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-center gap-3 rounded-lg bg-slate-900 px-3.5 py-2 text-sm text-white shadow-[0_6px_18px_rgba(15,23,42,0.25)] motion-reduce:animate-none ${
              t.leaving ? "translate-y-1.5 opacity-0 transition-[opacity,transform] duration-200 ease-out" : "animate-toast"
            }`}
          >
            <span>{t.message}</span>
            {t.action && (
              <button
                type="button"
                onClick={() => { t.action?.onClick(); dismiss(t.id); }}
                className="press -my-1 rounded px-1.5 py-1 font-medium text-indigo-300 hover:text-white"
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
