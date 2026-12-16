"use client";
import { useState } from "react";
import { Alert, ConfirmDialog, Dot, Icon, Menu, Textarea, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { isClosedStage } from "@/lib/board";
import { errText } from "@/lib/errors";
import { STAGE_COLOR, STAGE_LABEL } from "@/lib/format";
import type { DealStage } from "@/lib/types";
import { faChevronDown } from "@fortawesome/free-solid-svg-icons";

const STAGES = Object.keys(STAGE_LABEL) as DealStage[];

interface Props {
  dealId: string;
  title?: string;
  stage: DealStage;
  onChanged: () => void;
  /** Archived deals: show the stage but offer no way to change it. */
  readOnly?: boolean;
}

/**
 * Stage dropdown: pick a stage to move the deal (PATCH /deals/:id/stage, which writes the history row).
 * Won and Lost ask for confirmation first, with an optional note that becomes an activity.
 */
export function StageControl({ dealId, title, stage, onChanged, readOnly }: Props) {
  const toast = useToast();
  const [target, setTarget] = useState<DealStage | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    setTarget(null);
    setNote("");
  }

  async function move(to: DealStage, noteText?: string) {
    setBusy(true);
    setError(null);
    try {
      await api(`/deals/${dealId}/stage`, { method: "PATCH", body: { stage: to, note: noteText?.trim() || undefined } });
      toast(`Moved to ${STAGE_LABEL[to]}`);
      onChanged();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
      close();
    }
  }

  if (readOnly) {
    return (
      <span className="inline-flex h-7 items-center gap-[7px] rounded-md border border-slate-200 bg-slate-50 px-[9px] font-medium text-slate-700">
        <Dot color={STAGE_COLOR[stage]} />{STAGE_LABEL[stage]}
      </span>
    );
  }

  return (
    <div className="min-w-0">
      <Menu
        trigger={
          <button
            type="button"
            disabled={busy}
            aria-label={`Stage: ${STAGE_LABEL[stage]}. Change`}
            className="press inline-flex h-7 items-center gap-[7px] rounded-md border border-slate-200 bg-white px-[9px] font-medium text-slate-900 hover:bg-slate-50 disabled:opacity-60"
          >
            <Dot color={STAGE_COLOR[stage]} />
            {STAGE_LABEL[stage]}
            <Icon icon={faChevronDown} className="text-[10px] text-slate-500" />
          </button>
        }
        items={STAGES.map((s) => ({
          label: <span className="flex items-center gap-2"><Dot color={STAGE_COLOR[s]} />{STAGE_LABEL[s]}</span>,
          checked: s === stage,
          onSelect: () => {
            if (s === stage) return;
            if (isClosedStage(s)) setTarget(s);
            else void move(s);
          },
        }))}
      />
      {error && <div className="mt-2"><Alert>{error}</Alert></div>}
      <ConfirmDialog
        open={!!target}
        title={target ? `Mark deal as ${STAGE_LABEL[target].toLowerCase()}?` : "Change stage"}
        message={`${title ? `"${title}" will move` : "This deal will move"} from ${STAGE_LABEL[stage]} to ${target ? STAGE_LABEL[target] : ""}.`}
        confirmLabel={target ? `Mark as ${STAGE_LABEL[target].toLowerCase()}` : "Change stage"}
        danger={target === "LOST"}
        busy={busy}
        onConfirm={() => target && move(target, note)}
        onCancel={close}
        extra={<Textarea label="Note (optional)" value={note} maxLength={5000} onChange={(e) => setNote(e.target.value)} />}
      />
    </div>
  );
}
