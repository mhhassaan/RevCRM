"use client";
import Link from "next/link";
import { useState } from "react";
import { Button, Card, useToast } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import type { DealSummary } from "@/lib/types";
import { DealFormModal } from "./DealFormModal";
import { StageBadge } from "./badges";
import { faPlus } from "@fortawesome/free-solid-svg-icons";

interface Props {
  deals: DealSummary[];
  leadId: string;
  canCreate?: boolean;
  onChanged: () => void;
  bare?: boolean;
  /** Controlled "New deal" dialog: pass both to open it from the tab bar and hide the inline button. */
  addOpen?: boolean;
  onAddOpenChange?: (open: boolean) => void;
}

/** Deals of one lead with a "New deal" dialog (lead prefilled). */
export function DealsCard({ deals, leadId, canCreate = true, onChanged, bare, addOpen, onAddOpenChange }: Props) {
  const toast = useToast();
  const [localAdding, setLocalAdding] = useState(false);
  const controlled = onAddOpenChange !== undefined;
  const adding = controlled ? !!addOpen : localAdding;
  const setAdding = controlled ? onAddOpenChange : setLocalAdding;
  const content = (
    <>
      {canCreate && !controlled && (
        <div className="mb-2 flex justify-end">
          <Button size="sm" variant="secondary" onClick={() => setAdding(true)} icon={faPlus}>New deal</Button>
        </div>
      )}
      {deals.length === 0 ? <p className="py-6 text-center text-slate-500">No deals linked to this lead.</p> : (
        <ul>
          {deals.map((d) => (
            <li key={d.id} className="grid grid-cols-[1fr_auto_auto] items-center gap-3.5 border-b border-slate-100 px-1.5 py-2.5 last:border-b-0">
              {d.canOpen === false ? (
                <span className="min-w-0">
                  <span className="block truncate font-medium text-slate-900">{d.title}</span>
                  {d.owner && <span className="block truncate text-xs text-slate-500">Owned by {d.owner.name}</span>}
                </span>
              ) : (
                <Link href={`/deals/${d.id}`} className="truncate font-medium text-slate-900 hover:text-indigo-600 hover:underline">{d.title}</Link>
              )}
              <StageBadge stage={d.stage} />
              <span className="w-20 text-right font-medium">{formatMoney(d.value)}</span>
            </li>
          ))}
        </ul>
      )}
      <DealFormModal open={adding} defaultLeadId={leadId} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); toast("Deal created"); onChanged(); }} />
    </>
  );
  if (bare) return content;
  return <Card title={`Deals (${deals.length})`}>{content}</Card>;
}
