"use client";
import Link from "next/link";
import { useState } from "react";
import { Button, Card } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import type { DealSummary } from "@/lib/types";
import { DealFormModal } from "./DealFormModal";
import { StageBadge } from "./badges";
import { faHandshake, faPlus } from "@fortawesome/free-solid-svg-icons";

/** Deals of one lead with a "New deal" button (lead prefilled). */
export function DealsCard({ deals, leadId, canCreate = true, onChanged }: { deals: DealSummary[]; leadId: string; canCreate?: boolean; onChanged: () => void }) {
  const [adding, setAdding] = useState(false);
  return (
    <Card title={`Deals (${deals.length})`} icon={faHandshake}>
      {canCreate && (
        <div className="mb-3 flex justify-end">
          <Button size="sm" variant="secondary" onClick={() => setAdding(true)} icon={faPlus}>New deal</Button>
        </div>
      )}
      {deals.length === 0 ? <p className="text-sm text-slate-500">No deals for this lead yet.</p> : (
        <ul className="divide-y divide-slate-100">
          {deals.map((d) => (
            <li key={d.id} className="flex items-center justify-between py-2 text-sm">
              <Link href={`/deals/${d.id}`} className="font-medium text-indigo-600 hover:underline">{d.title}</Link>
              <span className="flex items-center gap-3"><span className="text-slate-600">{formatMoney(d.value)}</span><StageBadge stage={d.stage} /></span>
            </li>
          ))}
        </ul>
      )}
      <DealFormModal open={adding} defaultLeadId={leadId} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); onChanged(); }} />
    </Card>
  );
}
