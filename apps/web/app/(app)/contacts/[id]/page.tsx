"use client";
import { PageHeader } from "@/components/PageHeader";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { ContactForm } from "@/components/crm/ContactForm";
import { TasksCard } from "@/components/crm/TasksCard";
import { InfoRow } from "@/components/crm/DetailBits";
import { RelatedDeals, RelatedLeads } from "@/components/crm/related";
import { Alert, Badge, Button, Card, ConfirmDialog, Loading, Modal, Icon } from "@/components/ui";
import { api } from "@/lib/api";
import { errText } from "@/lib/errors";
import { formatDate } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import type { ContactDetail } from "@/lib/types";
import { faArrowLeft, faBoxArchive, faBriefcase, faBuilding, faCalendarDay, faCircleInfo, faEnvelope, faPen, faPhone, faRotateLeft, faUserTie } from "@fortawesome/free-solid-svg-icons";

export default function ContactDetailPage() {
  const { id } = useParams<{ id: string }>();
  const contact = useApi<ContactDetail>(`/contacts/${id}`);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  if (contact.loading && !contact.data) return <Loading />;
  if (contact.error || !contact.data) {
    return (
      <div className="space-y-3 p-5 pb-16">
        <Alert>{contact.status === 404 ? "This contact does not exist." : contact.error}</Alert>
        <Link href="/contacts" className="text-sm text-indigo-600 hover:underline">Back to contacts</Link>
      </div>
    );
  }
  const c = contact.data;
  const archived = !!c.archivedAt;

  async function toggleArchive() {
    setBusy(true);
    setActionError(null);
    try {
      await api(`/contacts/${id}/${archived ? "restore" : "archive"}`, { method: "POST" });
      contact.reload();
    } catch (e) {
      setActionError(errText(e));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <div className="space-y-6 p-5 pb-16">
      <PageHeader title="Contacts" />
      <Link href="/contacts" className="inline-flex items-center gap-1.5 text-sm text-indigo-600 hover:underline"><Icon icon={faArrowLeft} className="text-xs" />All contacts</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">{c.firstName} {c.lastName}</h1>
          {archived && <div className="mt-2"><Badge tone="yellow">Archived</Badge></div>}
        </div>
        {c.canEdit ? (
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setEditing(true)} icon={faPen}>Edit</Button>
            {archived ? <Button disabled={busy} onClick={toggleArchive} icon={faRotateLeft}>Restore</Button> : <Button variant="danger" onClick={() => setConfirming(true)} icon={faBoxArchive}>Archive</Button>}
          </div>
        ) : (
          <p className="text-xs text-slate-500">Only {c.createdBy.name} or an admin can edit this contact.</p>
        )}
      </div>
      {actionError && <Alert>{actionError}</Alert>}

      <Card title="Details" icon={faCircleInfo}>
        <dl className="divide-y divide-slate-100">
          <InfoRow label="Email" icon={faEnvelope}>{c.email && <a className="text-indigo-600 hover:underline" href={`mailto:${c.email}`}>{c.email}</a>}</InfoRow>
          <InfoRow label="Phone" icon={faPhone}>{c.phone}</InfoRow>
          <InfoRow label="Job title" icon={faBriefcase}>{c.jobTitle}</InfoRow>
          <InfoRow label="Company" icon={faBuilding}>{c.company && <Link className="text-indigo-600 hover:underline" href={`/companies/${c.company.id}`}>{c.company.name}</Link>}</InfoRow>
          <InfoRow label="Created by" icon={faUserTie}>{c.createdBy.name}</InfoRow>
          <InfoRow label="Created" icon={faCalendarDay}>{formatDate(c.createdAt)}</InfoRow>
        </dl>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <RelatedLeads leads={c.leads} />
        <RelatedDeals deals={c.deals} />
      </div>
      <TasksCard tasks={c.tasks} link={{ contactId: c.id }} onChanged={contact.reload} />

      <Modal open={editing} title="Edit contact" widthClass="max-w-xl" onClose={() => setEditing(false)}>
        <ContactForm contact={c} onCancel={() => setEditing(false)} onSaved={() => { setEditing(false); contact.reload(); }} />
      </Modal>
      <ConfirmDialog open={confirming} title="Archive contact" message={`Archive ${c.firstName} ${c.lastName}? They will be hidden from the directory but can be restored.`} confirmLabel="Archive" confirmIcon={faBoxArchive} busy={busy} onConfirm={toggleArchive} onCancel={() => setConfirming(false)} />
    </div>
  );
}
