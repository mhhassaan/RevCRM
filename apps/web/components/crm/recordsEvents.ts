"use client";
import { useEffect, useRef } from "react";

const EVENT = "crm:records-changed";

/** A contact or company was created, edited or archived: lists that sit beside the detail pane refresh. */
export const notifyRecordsChanged = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
};

export function useOnRecordsChanged(cb: () => void) {
  const ref = useRef(cb);
  useEffect(() => { ref.current = cb; });
  useEffect(() => {
    const h = () => ref.current();
    window.addEventListener(EVENT, h);
    return () => window.removeEventListener(EVENT, h);
  }, []);
}
