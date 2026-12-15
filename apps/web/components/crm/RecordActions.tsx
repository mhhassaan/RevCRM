"use client";
import { Button, Tooltip } from "@/components/ui";
import { faBoxArchive, faPen, faRotateLeft } from "@fortawesome/free-solid-svg-icons";

interface Props {
  noun: string;
  canEdit: boolean;
  creatorName: string;
  archived: boolean;
  busy?: boolean;
  onEdit: () => void;
  onArchive: () => void;
  onRestore: () => void;
}

/** Edit + Archive / Restore. When the API says the user cannot modify the record, the buttons are disabled with a tooltip saying why. */
export function RecordActions({ noun, canEdit, creatorName, archived, busy, onEdit, onArchive, onRestore }: Props) {
  const why = `Only ${creatorName}, who created it, or an admin can edit this ${noun}.`;
  const edit = <Button variant="secondary" icon={faPen} disabled={!canEdit} className={canEdit ? "" : "pointer-events-none"} onClick={onEdit}>Edit</Button>;
  const arch = archived
    ? <Button variant="secondary" icon={faRotateLeft} disabled={!canEdit || busy} className={canEdit ? "" : "pointer-events-none"} onClick={onRestore}>Restore</Button>
    : <Button variant="secondary" icon={faBoxArchive} disabled={!canEdit} className={canEdit ? "" : "pointer-events-none"} onClick={onArchive}>Archive</Button>;
  const buttons = <div className="flex shrink-0 items-center gap-1.5">{edit}{arch}</div>;
  if (canEdit) return buttons;
  // One tooltip for the pair (short, so it stays inside the pane); the full sentence is the accessible name
  return (
    <Tooltip content="Only the creator or an admin can edit">
      <span role="group" tabIndex={0} aria-label={why} className="inline-flex rounded-md">{buttons}</span>
    </Tooltip>
  );
}
