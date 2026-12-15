"use client";
import { PageHeader } from "@/components/PageHeader";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { PriorityBadge, StatusBadge } from "@/components/crm/badges";
import { AiAssistantCard } from "@/components/crm/AiAssistantCard";
import { ActivityFeed } from "@/components/crm/ActivityFeed";
import { DealsCard } from "@/components/crm/DealsCard";
import { TasksCard } from "@/components/crm/TasksCard";
import { InfoRow } from "@/components/crm/DetailBits";
import { LeadForm } from "@/components/crm/LeadForm";
import { useCurrentUser } from "@/components/AppShell";
import { Alert, Badge, Button, Card, ConfirmDialog, Loading, Modal, Icon } from "@/components/ui";
import { api } from "@/lib/api";
import { errText } from "@/lib/errors";
import { formatDate, SOURCE_LABEL } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import type { LeadDetail } from "@/lib/types";
import { faArrowLeft, faBoxArchive, faBuilding, faCalendarDay, faCircleInfo, faEnvelope, faPen, faPhone, faRotateLeft, faUser, faUserTie } from "@fortawesome/free-solid-svg-icons";

export default function LeadDetailPage() {
  const { id } = useParams<{ id: string }>();
  const me = useCurrentUser();
  const lead = useApi<LeadDetail>(`/leads/${id}`);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  if (lead.loading && !lead.data) return <Loading />;
  if (lead.error || !lead.data) {
    return (
      <div className="space-y-3 p-5 pb-16">
        <Alert>{lead.status === 404 ? "This lead does not exist or you do not have access to it." : lead.error}</Alert>
        <Link href="/leads" className="text-sm text-indigo-600 hover:underline">Back to leads</Link>
      </div>
    );
  }
  const l = lead.data;
  const archived = !!l.archivedAt;

  async function toggleArchive() {
    setBusy(true);
    setActionError(null);
    try {
      await api(`/leads/${id}/${archived ? "restore" : "archive"}`, { method: "POST" });
      setConfirming(false);
      lead.reload();
    } catch (e) {
      setActionError(errText(e));
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6 p-5 pb-16">
      <PageHeader title="Leads" />
      <Link href="/leads" className="inline-flex items-center gap-1.5 text-sm text-indigo-600 hover:underline"><Icon icon={faArrowLeft} className="text-xs" />All leads</Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">{l.name}</h1>
          <div className="mt-2 flex flex-wrap gap-2">
            <StatusBadge status={l.status} />
            <PriorityBadge priority={l.priority} />
            <Badge>{SOURCE_LABEL[l.source]}</Badge>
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

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Details" icon={faCircleInfo}>
            <dl className="divide-y divide-slate-100">
              <InfoRow label="Email" icon={faEnvelope}>{l.email && <a className="text-indigo-600 hover:underline" href={`mailto:${l.email}`}>{l.email}</a>}</InfoRow>
              <InfoRow label="Phone" icon={faPhone}>{l.phone}</InfoRow>
              <InfoRow label="Company" icon={faBuilding}>
                {l.company ? <Link className="text-indigo-600 hover:underline" href={`/companies/${l.company.id}`}>{l.company.name}</Link> : l.companyName}
              </InfoRow>
              <InfoRow label="Contact" icon={faUser}>
                {l.contact && <Link className="text-indigo-600 hover:underline" href={`/contacts/${l.contact.id}`}>{l.contact.firstName} {l.contact.lastName}</Link>}
              </InfoRow>
              <InfoRow label="Owner" icon={faUserTie}>{l.owner?.name ?? "Unassigned"}</InfoRow>
              <InfoRow label="Created" icon={faCalendarDay}>{formatDate(l.createdAt)}</InfoRow>
            </dl>
            {l.notes && (
              <div className="mt-3 border-t border-slate-100 pt-3">
                <h3 className="text-xs font-semibold uppercase text-slate-500">Notes</h3>
                <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{l.notes}</p>
              </div>
            )}
          </Card>

          <DealsCard deals={l.deals} leadId={l.id} canCreate={!archived} onChanged={lead.reload} />
          <TasksCard tasks={l.tasks} link={{ leadId: l.id }} onChanged={lead.reload} />
          <ActivityFeed activities={l.activities} parent={{ leadId: l.id }} onAdded={lead.reload} />
        </div>

        <div>
          <AiAssistantCard leadId={l.id} archived={archived} onActivitySaved={lead.reload} />
        </div>
      </div>

      <Modal open={editing} title="Edit lead" widthClass="max-w-2xl" onClose={() => setEditing(false)}>
        <LeadForm
          lead={l}
          onCancel={() => setEditing(false)}
          onSaved={() => { setEditing(false); lead.reload(); }}
        />
      </Modal>
      <ConfirmDialog
        open={confirming}
        title="Archive lead"
        message={`Archive "${l.name}"? It will be hidden from the leads list, but you can restore it later${me.role === "ADMIN" ? "" : " from the archived view"}.`}
        confirmLabel="Archive" confirmIcon={faBoxArchive}
        busy={busy}
        onConfirm={toggleArchive}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
