"use client";
import type { ReactNode } from "react";
import { faXmark, type IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { Button } from "./Button";
import { Modal } from "./Modal";

interface Props {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  busy?: boolean;
  danger?: boolean;
  /** Icon on the confirm button */
  confirmIcon?: IconDefinition;
  /** Optional extra content (e.g. a note field) between the message and the buttons */
  extra?: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}

/** "Are you sure?" modal used before archiving. */
export function ConfirmDialog({ open, title, message, confirmLabel, busy, danger = true, confirmIcon, extra, onConfirm, onCancel }: Props) {
  return (
    <Modal open={open} title={title} onClose={onCancel}>
      <p className="mb-4 text-sm text-slate-600">{message}</p>
      {extra && <div className="mb-4">{extra}</div>}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" icon={faXmark} onClick={onCancel}>Cancel</Button>
        <Button variant={danger ? "danger" : "primary"} icon={confirmIcon} disabled={busy} onClick={onConfirm}>
          {busy ? "Working..." : confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}
