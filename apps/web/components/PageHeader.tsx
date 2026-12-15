"use client";
import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useShell } from "@/components/AppShell";

/**
 * Sets the top bar title and (optionally) its primary action slot. Renders nothing in place:
 * the title and actions are portalled into the shell's top bar, so they keep this page's state.
 *   <PageHeader title="Tasks" actions={<Button icon={faPlus} onClick={...}>New task</Button>} />
 */
export function PageHeader({ title, actions }: { title: string; actions?: ReactNode }) {
  const { titleEl, actionsEl } = useShell();
  useEffect(() => {
    document.title = `${title} · RevCRM`;
  }, [title]);
  return (
    <>
      {titleEl && createPortal(title, titleEl)}
      {actionsEl && actions ? createPortal(actions, actionsEl) : null}
    </>
  );
}
