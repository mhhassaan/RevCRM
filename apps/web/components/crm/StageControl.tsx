"use client";
import { useState } from "react";
import { Alert, Card, ConfirmDialog, Textarea } from "@/components/ui";
import { api } from "@/lib/api";
import { errText } from "@/lib/errors";
import { STAGE_LABEL } from "@/lib/format";
import type { DealStage } from "@/lib/types";

const STAGES = Object.keys(STAGE_LABEL) as DealStage[];

interface Props {
  dealId: string;
  stage: DealStage;
  onChanged: () => void;
}

/**
 * Stepper New opportunity -> ... -> Won / Lost. Clicking a step asks for confirmation
 * (with an optional note that becomes an activity), then calls PATCH /deals/:id/stage.
 */
export function StageControl({ dealId, stage, onChanged }: Props) {
  const [target, setTarget] = useState<DealStage | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    setTarget(null);
    setNote("");
  }

  async function confirm() {
    if (!target) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/deals/${dealId}/stage`, { method: "PATCH", body: { stage: target, note: note.trim() || undefined } });
      close();
      onChanged();
    } catch (e) {
      setError(errText(e));
      close();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Stage">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Change stage">
        {STAGES.map((s) => {
          const current = s === stage;
          const tone = s === "WON" ? "bg-green-600 text-white" : s === "LOST" ? "bg-red-600 text-white" : "bg-indigo-600 text-white";
          return (
            <button
              key={s}
              type="button"
              disabled={current}
              aria-current={current ? "step" : undefined}
              onClick={() => setTarget(s)}
              className={`rounded-md border px-3 py-1.5 text-sm font-medium transition-colors ${
                current ? `${tone} border-transparent` : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {STAGE_LABEL[s]}
            </button>
          );
        })}
      </div>
      {error && <div className="mt-3"><Alert>{error}</Alert></div>}
      <ConfirmDialog
        open={!!target}
        title="Change stage"
        message={`Move this deal from ${STAGE_LABEL[stage]} to ${target ? STAGE_LABEL[target] : ""}?`}
        confirmLabel="Change stage"
        danger={target === "LOST"}
        busy={busy}
        onConfirm={confirm}
        onCancel={close}
        extra={<Textarea label="Note (optional)" value={note} maxLength={5000} onChange={(e) => setNote(e.target.value)} />}
      />
    </Card>
  );
}
