"use client";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ContactForm } from "@/components/crm/ContactForm";
import { DealRows, Fact, LeadRows, linkCls, Section } from "@/components/crm/DetailParts";
import { TasksCard } from "@/components/crm/TasksCard";
import { RecordActions } from "@/components/crm/RecordActions";
import { notifyRecordsChanged } from "@/components/crm/recordsEvents";
import { Alert, Badge, ConfirmDialog, Modal, Skeleton, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { errText } from "@/lib/errors";
import { initials } from "@/lib/format";
import { useRememberRecent } from "@/lib/recent";
import { useApi } from "@/lib/hooks";
import type { ContactDetail } from "@/lib/types";

export default function ContactDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const sp = useSearchParams();
  const listHref = `/contacts${sp.toString() ? `?${sp.toString()}` : ""}`;
  const contact = useApi<ContactDetail>(`/contacts/${id}`);
  useRememberRecent(contact.data ? { kind: "contact", id, label: `${contact.data.firstName} ${contact.data.lastName}`, sub: contact.data.company?.name ?? undefined } : null);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const changed = () => { contact.reload(); notifyRecordsChanged(); };

  if (contact.loading && !contact.data) {
    return <div className="space-y-3 p-5" role="status" aria-label="Loading contact"><Skeleton className="h-3 w-32" /><Skeleton className="h-8 w-1/2" /><Skeleton className="h-16 w-full" /></div>;
  }
  if (contact.error || !contact.data) {
    return (
      <div className="space-y-3 p-5">
        <Alert>{contact.status === 404 ? "This contact does not exist." : contact.error}</Alert>
        <Link href={listHref} className={linkCls}>Contacts</Link>
      </div>
    );
  }
  const c = contact.data;
  const name = `${c.firstName} ${c.lastName}`;
  const archived = !!c.archivedAt;

  async function setArchived(next: boolean) {
    setBusy(true);
    setActionError(null);
    try {
      await api(`/contacts/${id}/${next ? "archive" : "restore"}`, { method: "POST" });
      toast(next ? "Contact archived" : "Contact restored");
      changed();
      if (next && !sp.get("archived")) router.push(listHref);
    } catch (e) {
      setActionError(errText(e));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-5 pb-16 pt-4">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500">
        <Link href={listHref} className="hover:text-slate-900 hover:underline">Contacts</Link>
        <span aria-hidden>/</span>
        <span className="truncate text-slate-900">{name}</span>
      </nav>

      <div className="mt-3 flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-slate-100 text-sm font-semibold text-slate-700" aria-hidden>{initials(name)}</span>
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-xl font-semibold leading-tight text-slate-900">{name}{archived && <> <Badge tone="yellow">Archived</Badge></>}</h1>
          <p className="mt-0.5 text-slate-500">
            {c.jobTitle}
            {c.jobTitle && c.company && " at "}
            {c.company && <Link href={`/companies/${c.company.id}`} className="text-slate-700 hover:underline">{c.company.name}</Link>}
          </p>
        </div>
        <RecordActions noun="contact" canEdit={c.canEdit} creatorName={c.createdBy.name} archived={archived} busy={busy} onEdit={() => setEditing(true)} onArchive={() => setConfirming(true)} onRestore={() => setArchived(false)} />
      </div>
      {actionError && <div className="mt-3"><Alert>{actionError}</Alert></div>}

      <div className="mt-4 grid grid-cols-2 gap-3 border-y border-slate-200 py-3 sm:grid-cols-4">
        <Fact label="Email" wrap>{c.email && <a className={linkCls} href={`mailto:${c.email}`}>{c.email}</a>}</Fact>
        <Fact label="Phone">{c.phone}</Fact>
        <Fact label="Job title">{c.jobTitle}</Fact>
        <Fact label="Company">{c.company && <Link className={linkCls} href={`/companies/${c.company.id}`}>{c.company.name}</Link>}</Fact>
      </div>

      <Section title="Related leads" count={c.leads.length} empty="No leads you can see."><LeadRows leads={c.leads} /></Section>
      <Section title="Deals" count={c.deals.length} empty="No deals yet."><DealRows deals={c.deals} /></Section>
      <div className="mt-5"><TasksCard tasks={c.tasks} link={{ contactId: c.id }} onChanged={changed} canAdd={!archived} /></div>

      <p className="mt-6 text-xs text-slate-400">Created by {c.createdBy.name}</p>

      <Modal open={editing} title="Edit contact" widthClass="max-w-xl" onClose={() => setEditing(false)}>
        <ContactForm contact={c} onCancel={() => setEditing(false)} onSaved={() => { setEditing(false); toast("Contact saved"); changed(); }} />
      </Modal>
      <ConfirmDialog open={confirming} title="Archive this contact?" message={`${name} will be hidden from the directory. You can restore them later.`} confirmLabel="Archive" busy={busy} onConfirm={() => setArchived(true)} onCancel={() => setConfirming(false)} />
    </div>
  );
}
