"use client";
import { PageHeader } from "@/components/PageHeader";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { CompanyForm } from "@/components/crm/CompanyForm";
import { InfoRow } from "@/components/crm/DetailBits";
import { RelatedContacts, RelatedDeals, RelatedLeads } from "@/components/crm/related";
import { Alert, Badge, Button, Card, ConfirmDialog, Loading, Modal, Icon } from "@/components/ui";
import { api } from "@/lib/api";
import { errText } from "@/lib/errors";
import { formatDate } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import type { CompanyDetail } from "@/lib/types";
import { faArrowLeft, faBoxArchive, faCalendarDay, faCircleInfo, faGlobe, faIndustry, faPen, faRotateLeft, faUserTie } from "@fortawesome/free-solid-svg-icons";

export default function CompanyDetailPage() {
  const { id } = useParams<{ id: string }>();
  const company = useApi<CompanyDetail>(`/companies/${id}`);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  if (company.loading && !company.data) return <Loading />;
  if (company.error || !company.data) {
    return (
      <div className="space-y-3 p-5 pb-16">
        <Alert>{company.status === 404 ? "This company does not exist." : company.error}</Alert>
        <Link href="/companies" className="text-sm text-indigo-600 hover:underline">Back to companies</Link>
      </div>
    );
  }
  const c = company.data;
  const archived = !!c.archivedAt;

  async function toggleArchive() {
    setBusy(true);
    setActionError(null);
    try {
      await api(`/companies/${id}/${archived ? "restore" : "archive"}`, { method: "POST" });
      company.reload();
    } catch (e) {
      setActionError(errText(e));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <div className="space-y-6 p-5 pb-16">
      <PageHeader title="Companies" />
      <Link href="/companies" className="inline-flex items-center gap-1.5 text-sm text-indigo-600 hover:underline"><Icon icon={faArrowLeft} className="text-xs" />All companies</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">{c.name}</h1>
          {archived && <div className="mt-2"><Badge tone="yellow">Archived</Badge></div>}
        </div>
        {c.canEdit ? (
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setEditing(true)} icon={faPen}>Edit</Button>
            {archived ? <Button disabled={busy} onClick={toggleArchive} icon={faRotateLeft}>Restore</Button> : <Button variant="danger" onClick={() => setConfirming(true)} icon={faBoxArchive}>Archive</Button>}
          </div>
        ) : (
          <p className="text-xs text-slate-500">Only {c.createdBy.name} or an admin can edit this company.</p>
        )}
      </div>
      {actionError && <Alert>{actionError}</Alert>}

      <Card title="Details" icon={faCircleInfo}>
        <dl className="divide-y divide-slate-100">
          <InfoRow label="Website" icon={faGlobe}>{c.website && <a className="text-indigo-600 hover:underline" href={c.website} target="_blank" rel="noreferrer">{c.website}</a>}</InfoRow>
          <InfoRow label="Industry" icon={faIndustry}>{c.industry}</InfoRow>
          <InfoRow label="Created by" icon={faUserTie}>{c.createdBy.name}</InfoRow>
          <InfoRow label="Created" icon={faCalendarDay}>{formatDate(c.createdAt)}</InfoRow>
        </dl>
      </Card>
      <div className="grid gap-6 lg:grid-cols-3">
        <RelatedContacts contacts={c.contacts} />
        <RelatedLeads leads={c.leads} />
        <RelatedDeals deals={c.deals} />
      </div>

      <Modal open={editing} title="Edit company" onClose={() => setEditing(false)}>
        <CompanyForm company={c} onCancel={() => setEditing(false)} onSaved={() => { setEditing(false); company.reload(); }} />
      </Modal>
      <ConfirmDialog open={confirming} title="Archive company" message={`Archive "${c.name}"? It will be hidden from the directory but can be restored.`} confirmLabel="Archive" confirmIcon={faBoxArchive} busy={busy} onConfirm={toggleArchive} onCancel={() => setConfirming(false)} />
    </div>
  );
}
