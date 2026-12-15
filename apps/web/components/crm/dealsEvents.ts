"use client";
import { useEffect, useRef } from "react";

const EVENT = "crm:deals-changed";

/** Tell the deals list / board (which live beside the detail pane) that a deal was created, moved, edited or archived. */
export const notifyDealsChanged = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
};

/** Run `cb` whenever notifyDealsChanged() is called. */
export function useOnDealsChanged(cb: () => void) {
  const ref = useRef(cb);
  useEffect(() => { ref.current = cb; });
  useEffect(() => {
    const h = () => ref.current();
    window.addEventListener(EVENT, h);
    return () => window.removeEventListener(EVENT, h);
  }, []);
}
