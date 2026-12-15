"use client";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { CompanyForm } from "@/components/crm/CompanyForm";
import { ContactRows, DealRows, Fact, LeadRows, linkCls, Section } from "@/components/crm/DetailParts";
import { RecordActions } from "@/components/crm/RecordActions";
import { notifyRecordsChanged } from "@/components/crm/recordsEvents";
import { Alert, Badge, ConfirmDialog, Icon, Modal, Skeleton, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { isClosedStage } from "@/lib/board";
import { errText } from "@/lib/errors";
import { formatMoney } from "@/lib/format";
import { useRememberRecent } from "@/lib/recent";
import { useApi } from "@/lib/hooks";
import type { CompanyDetail } from "@/lib/types";
import { faBuilding } from "@fortawesome/free-solid-svg-icons";

export default function CompanyDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const sp = useSearchParams();
  const listHref = `/companies${sp.toString() ? `?${sp.toString()}` : ""}`;
  const company = useApi<CompanyDetail>(`/companies/${id}`);
  useRememberRecent(company.data ? { kind: "company", id, label: company.data.name, sub: company.data.industry ?? undefined } : null);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const changed = () => { company.reload(); notifyRecordsChanged(); };

  if (company.loading && !company.data) {
    return <div className="space-y-3 p-5" role="status" aria-label="Loading company"><Skeleton className="h-3 w-32" /><Skeleton className="h-8 w-1/2" /><Skeleton className="h-16 w-full" /></div>;
  }
  if (company.error || !company.data) {
    return (
      <div className="space-y-3 p-5">
        <Alert>{company.status === 404 ? "This company does not exist." : company.error}</Alert>
        <Link href={listHref} className={linkCls}>Companies</Link>
      </div>
    );
  }
  const c = company.data;
  const archived = !!c.archivedAt;
  const pipeline = c.deals.filter((d) => !isClosedStage(d.stage)).reduce((n, d) => n + d.value, 0);

  async function setArchived(next: boolean) {
    setBusy(true);
    setActionError(null);
    try {
      await api(`/companies/${id}/${next ? "archive" : "restore"}`, { method: "POST" });
      toast(next ? "Company archived" : "Company restored");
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
        <Link href={listHref} className="hover:text-slate-900 hover:underline">Companies</Link>
        <span aria-hidden>/</span>
        <span className="truncate text-slate-900">{c.name}</span>
      </nav>

      <div className="mt-3 flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-slate-100 text-slate-600" aria-hidden><Icon icon={faBuilding} /></span>
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-xl font-semibold leading-tight text-slate-900">{c.name}{archived && <> <Badge tone="yellow">Archived</Badge></>}</h1>
          <p className="mt-0.5 text-slate-500">{c.industry || "No industry set"}</p>
        </div>
        <RecordActions noun="company" canEdit={c.canEdit} creatorName={c.createdBy.name} archived={archived} busy={busy} onEdit={() => setEditing(true)} onArchive={() => setConfirming(true)} onRestore={() => setArchived(false)} />
      </div>
      {actionError && <div className="mt-3"><Alert>{actionError}</Alert></div>}

      <div className="mt-4 grid grid-cols-2 gap-3 border-y border-slate-200 py-3 sm:grid-cols-4">
        <Fact label="Website">{c.website && <a className={linkCls} href={c.website} target="_blank" rel="noreferrer">{c.website.replace(/^https?:\/\//, "")}</a>}</Fact>
        <Fact label="Industry">{c.industry}</Fact>
        <Fact label="Contacts">{String(c.contacts.length)}</Fact>
        <Fact label="Open pipeline">{formatMoney(pipeline)}</Fact>
      </div>

      <Section title="Contacts" count={c.contacts.length} empty="No contacts at this company yet."><ContactRows contacts={c.contacts} /></Section>
      <Section title="Leads" count={c.leads.length} empty="No leads you can see."><LeadRows leads={c.leads} /></Section>
      <Section title="Deals" count={c.deals.length} empty="No deals yet."><DealRows deals={c.deals} /></Section>

      <p className="mt-6 text-xs text-slate-400">Created by {c.createdBy.name}</p>

      <Modal open={editing} title="Edit company" widthClass="max-w-md" onClose={() => setEditing(false)}>
        <CompanyForm company={c} onCancel={() => setEditing(false)} onSaved={() => { setEditing(false); toast("Company saved"); changed(); }} />
      </Modal>
      <ConfirmDialog open={confirming} title="Archive this company?" message={`${c.name} will be hidden from the directory. You can restore it later.`} confirmLabel="Archive" busy={busy} onConfirm={() => setArchived(true)} onCancel={() => setConfirming(false)} />
    </div>
  );
}
