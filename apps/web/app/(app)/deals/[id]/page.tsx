"use client";
import { PageHeader } from "@/components/PageHeader";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useCurrentUser } from "@/components/AppShell";
import { ActivityFeed } from "@/components/crm/ActivityFeed";
import { DealFormModal } from "@/components/crm/DealFormModal";
import { InfoRow } from "@/components/crm/DetailBits";
import { StageBadge } from "@/components/crm/badges";
import { StageControl } from "@/components/crm/StageControl";
import { TasksCard } from "@/components/crm/TasksCard";
import { Alert, Badge, Button, Card, ConfirmDialog, Loading, Icon } from "@/components/ui";
import { api } from "@/lib/api";
import { errText } from "@/lib/errors";
import { formatDate, formatDateTime, formatMoney, STAGE_LABEL } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import type { DealDetail } from "@/lib/types";
import { faArrowLeft, faBoxArchive, faBuilding, faBullseye, faCalendarCheck, faCalendarDay, faCircleInfo, faClockRotateLeft, faFlagCheckered, faPen, faRotateLeft, faUser, faUserTie } from "@fortawesome/free-solid-svg-icons";

export default function DealDetailPage() {
  const { id } = useParams<{ id: string }>();
  const me = useCurrentUser();
  const deal = useApi<DealDetail>(`/deals/${id}`);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  if (deal.loading && !deal.data) return <Loading />;
  if (deal.error || !deal.data) {
    return (
      <div className="space-y-3 p-5 pb-16">
        <Alert>{deal.status === 404 ? "This deal does not exist or you do not have access to it." : deal.error}</Alert>
        <Link href="/deals" className="text-sm text-indigo-600 hover:underline">Back to deals</Link>
      </div>
    );
  }
  const d = deal.data;
  const archived = !!d.archivedAt;

  async function toggleArchive() {
    setBusy(true);
    setActionError(null);
    try {
      await api(`/deals/${id}/${archived ? "restore" : "archive"}`, { method: "POST" });
      deal.reload();
    } catch (e) {
      setActionError(errText(e));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <div className="space-y-6 p-5 pb-16">
      <PageHeader title="Deals" />
      <Link href="/deals" className="inline-flex items-center gap-1.5 text-sm text-indigo-600 hover:underline"><Icon icon={faArrowLeft} className="text-xs" />All deals</Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">{d.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <StageBadge stage={d.stage} />
            <span className="text-lg font-semibold text-slate-900">{formatMoney(d.value)}</span>
            {archived && <Badge tone="yellow">Archived</Badge>}
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setEditing(true)} icon={faPen}>Edit</Button>
          {archived ? (
            <Button onClick={toggleArchive} disabled={busy} icon={faRotateLeft}>Restore</Button>
          ) : (
            <Button variant="danger" onClick={() => setConfirming(true)} icon={faBoxArchive}>Archive</Button>
          )}
        </div>
      </div>
      {actionError && <Alert>{actionError}</Alert>}

      <StageControl dealId={d.id} stage={d.stage} onChanged={deal.reload} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <TasksCard tasks={d.tasks} link={{ dealId: d.id }} onChanged={deal.reload} />
          <ActivityFeed activities={d.activities} parent={{ dealId: d.id }} onAdded={deal.reload} />
        </div>

        <div className="space-y-6">
          <Card title="Details" icon={faCircleInfo}>
            <dl className="divide-y divide-slate-100">
              <InfoRow label="Lead" icon={faBullseye}><Link className="text-indigo-600 hover:underline" href={`/leads/${d.lead.id}`}>{d.lead.name}</Link></InfoRow>
              <InfoRow label="Company" icon={faBuilding}>{d.company && <Link className="text-indigo-600 hover:underline" href={`/companies/${d.company.id}`}>{d.company.name}</Link>}</InfoRow>
              <InfoRow label="Contact" icon={faUser}>{d.contact && <Link className="text-indigo-600 hover:underline" href={`/contacts/${d.contact.id}`}>{d.contact.firstName} {d.contact.lastName}</Link>}</InfoRow>
              <InfoRow label="Owner" icon={faUserTie}>{d.owner.name}</InfoRow>
              <InfoRow label="Expected close" icon={faCalendarCheck}>{d.expectedCloseDate && formatDate(d.expectedCloseDate)}</InfoRow>
              <InfoRow label="Closed" icon={faFlagCheckered}>{d.closedAt && formatDate(d.closedAt)}</InfoRow>
              <InfoRow label="Created" icon={faCalendarDay}>{formatDate(d.createdAt)}</InfoRow>
            </dl>
          </Card>

          <Card title="Stage history" icon={faClockRotateLeft}>
            <ol className="relative space-y-4 border-l border-slate-200 pl-4">
              {d.history.map((h) => (
                <li key={h.id} className="relative text-sm">
                  <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-indigo-500" />
                  <div className="text-slate-900">
                    {h.fromStage ? <>{STAGE_LABEL[h.fromStage]} &rarr; <strong>{STAGE_LABEL[h.toStage]}</strong></> : <>Created as <strong>{STAGE_LABEL[h.toStage]}</strong></>}
                  </div>
                  <div className="text-xs text-slate-500">{h.changedBy.name} - {formatDateTime(h.changedAt)}</div>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>

      <DealFormModal open={editing} deal={d} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); deal.reload(); }} />
      <ConfirmDialog
        open={confirming}
        title="Archive deal"
        message={`Archive "${d.title}"? It will be hidden from the deals list, but you can restore it later${me.role === "ADMIN" ? "" : " from the archived view"}.`}
        confirmLabel="Archive" confirmIcon={faBoxArchive}
        busy={busy}
        onConfirm={toggleArchive}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
