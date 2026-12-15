"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { PriorityBadge, StageBadge, StatusBadge } from "@/components/crm/badges";
import { InfoRow } from "@/components/crm/DetailBits";
import { LeadForm } from "@/components/crm/LeadForm";
import { useCurrentUser } from "@/components/AppShell";
import { Alert, Badge, Button, Card, ConfirmDialog, Loading, Modal } from "@/components/ui";
import { api } from "@/lib/api";
import { errText } from "@/lib/errors";
import { formatDate, formatMoney, SOURCE_LABEL } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import type { LeadDetail } from "@/lib/types";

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
      <div className="space-y-3">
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
    <div className="space-y-6">
      <Link href="/leads" className="text-sm text-indigo-600 hover:underline">&larr; All leads</Link>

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
          <Button variant="secondary" onClick={() => setEditing(true)}>Edit</Button>
          {archived ? (
            <Button onClick={toggleArchive} disabled={busy}>Restore</Button>
          ) : (
            <Button variant="danger" onClick={() => setConfirming(true)}>Archive</Button>
          )}
        </div>
      </div>
      {actionError && <Alert>{actionError}</Alert>}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Details">
            <dl className="divide-y divide-slate-100">
              <InfoRow label="Email">{l.email && <a className="text-indigo-600 hover:underline" href={`mailto:${l.email}`}>{l.email}</a>}</InfoRow>
              <InfoRow label="Phone">{l.phone}</InfoRow>
              <InfoRow label="Company">
                {l.company ? <Link className="text-indigo-600 hover:underline" href={`/companies/${l.company.id}`}>{l.company.name}</Link> : l.companyName}
              </InfoRow>
              <InfoRow label="Contact">
                {l.contact && <Link className="text-indigo-600 hover:underline" href={`/contacts/${l.contact.id}`}>{l.contact.firstName} {l.contact.lastName}</Link>}
              </InfoRow>
              <InfoRow label="Owner">{l.owner?.name ?? "Unassigned"}</InfoRow>
              <InfoRow label="Created">{formatDate(l.createdAt)}</InfoRow>
            </dl>
            {l.notes && (
              <div className="mt-3 border-t border-slate-100 pt-3">
                <h3 className="text-xs font-semibold uppercase text-slate-500">Notes</h3>
                <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{l.notes}</p>
              </div>
            )}
          </Card>

          <Card title={`Deals (${l.deals.length})`}>
            {l.deals.length === 0 ? <p className="text-sm text-slate-500">No deals for this lead yet.</p> : (
              <ul className="divide-y divide-slate-100">
                {l.deals.map((d) => (
                  <li key={d.id} className="flex items-center justify-between py-2 text-sm">
                    <span className="text-slate-900">{d.title}</span>
                    <span className="flex items-center gap-3"><span className="text-slate-600">{formatMoney(d.value)}</span><StageBadge stage={d.stage} /></span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title={`Tasks (${l.tasks.length})`}>
            {l.tasks.length === 0 ? <p className="text-sm text-slate-500">No tasks yet.</p> : (
              <ul className="divide-y divide-slate-100">
                {l.tasks.map((t) => (
                  <li key={t.id} className="flex items-center justify-between py-2 text-sm">
                    <span className={t.status === "PENDING" ? "text-slate-900" : "text-slate-400 line-through"}>{t.title}</span>
                    <span className="text-slate-500">{t.assignee.name} - due {formatDate(t.dueDate)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title={`Activity (${l.activities.length})`}>
            {l.activities.length === 0 ? <p className="text-sm text-slate-500">No activity recorded yet.</p> : (
              <ul className="space-y-3">
                {l.activities.map((a) => (
                  <li key={a.id} className="text-sm">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <Badge>{a.type}</Badge> {a.author.name} - {formatDate(a.createdAt)}
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-slate-800">{a.body}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div>
          {/* Phase 5 plugs the AI summary / email draft in here */}
          <Card title="AI Assistant">
            <p className="text-sm text-slate-500">Coming in Phase 5: lead summary and follow-up email drafts.</p>
          </Card>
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
        confirmLabel="Archive"
        busy={busy}
        onConfirm={toggleArchive}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
