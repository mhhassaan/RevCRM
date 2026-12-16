"use client";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ActivityFeed } from "@/components/crm/ActivityFeed";
import { Fact, linkCls } from "@/components/crm/DetailParts";
import { DealFormModal } from "@/components/crm/DealFormModal";
import { StageControl } from "@/components/crm/StageControl";
import { TasksCard } from "@/components/crm/TasksCard";
import { notifyDealsChanged } from "@/components/crm/dealsEvents";
import { Alert, Badge, Button, ConfirmDialog, Icon, Skeleton, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { isClosedStage, isCloseOverdue } from "@/lib/board";
import { errText } from "@/lib/errors";
import { dateOnly, formatDate, formatMoney, formatRelative, STAGE_LABEL } from "@/lib/format";
import { useRememberRecent } from "@/lib/recent";
import { useApi } from "@/lib/hooks";
import type { DealDetail } from "@/lib/types";
import { faBoxArchive, faPen, faRotateLeft, faXmark } from "@fortawesome/free-solid-svg-icons";

const link = linkCls;

export default function DealDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const sp = useSearchParams();
  const listHref = `/deals${sp.toString() ? `?${sp.toString()}` : ""}`; // keep the list's filters, sort and page
  const deal = useApi<DealDetail>(`/deals/${id}`);
  useRememberRecent(deal.data ? { kind: "deal", id, label: deal.data.title, sub: formatMoney(deal.data.value) } : null);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const changed = () => { deal.reload(); notifyDealsChanged(); };

  if (deal.loading && !deal.data) {
    return (
      <div className="space-y-3 p-4" role="status" aria-label="Loading deal">
        <Skeleton className="h-3 w-24" /><Skeleton className="h-6 w-3/4" /><Skeleton className="h-4 w-1/2" /><Skeleton className="h-24 w-full" />
      </div>
    );
  }
  if (deal.error || !deal.data) {
    return (
      <div className="space-y-3 p-4">
        <Alert>{deal.status === 404 ? "This deal does not exist or you do not have access to it." : deal.error}</Alert>
        <Link href={listHref} className={link}>Deals</Link>
      </div>
    );
  }
  const d = deal.data;
  const archived = !!d.archivedAt;
  const overdue = isCloseOverdue(d.stage, d.expectedCloseDate);
  const closed = isClosedStage(d.stage);

  async function setArchived(next: boolean, undo = false) {
    setBusy(true);
    setActionError(null);
    try {
      await api(`/deals/${id}/${next ? "archive" : "restore"}`, { method: "POST" });
      notifyDealsChanged();
      if (next) {
        toast("Deal archived", { action: { label: "Undo", onClick: () => { void api(`/deals/${id}/restore`, { method: "POST" }).then(notifyDealsChanged).catch(() => {}); } } });
        router.push(listHref);
      } else {
        if (!undo) toast("Deal restored");
        deal.reload();
      }
    } catch (e) {
      setActionError(errText(e));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <div className="px-[18px] pb-16 pt-3.5">
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5">
          <Link href={listHref} className="hover:text-slate-900 hover:underline">Deals</Link>
          <span aria-hidden>/</span>
          <span className="truncate text-slate-900">{d.title}</span>
        </nav>
        <Link href={listHref} aria-label="Close deal detail" className="press ml-auto grid size-6 shrink-0 place-items-center rounded text-slate-500 hover:bg-slate-100 max-[1099px]:hidden">
          <Icon icon={faXmark} />
        </Link>
      </div>

      <div className="mt-2.5 min-w-0">
        <h1 className="break-words text-[17px] font-semibold leading-tight text-slate-900">{d.title}</h1>
        <p className="mt-0.5 text-slate-500">{d.company?.name ?? d.lead.name}{archived && <> <Badge tone="yellow">Archived</Badge></>}</p>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <StageControl dealId={d.id} title={d.title} stage={d.stage} onChanged={changed} readOnly={archived} />
        <span className="flex-1" />
        {!archived && <Button size="sm" variant="secondary" icon={faPen} onClick={() => setEditing(true)}>Edit</Button>}
        {archived ? (
          <Button size="sm" variant="secondary" icon={faRotateLeft} disabled={busy} onClick={() => setArchived(false)}>Restore</Button>
        ) : (
          <Button size="sm" variant="secondary" icon={faBoxArchive} onClick={() => setConfirming(true)}>Archive</Button>
        )}
      </div>
      {actionError && <div className="mt-2"><Alert>{actionError}</Alert></div>}
      {archived && <div className="mt-3"><Alert tone="info">This deal is archived. Restore it to make changes.</Alert></div>}

      <div className="mt-4 grid grid-cols-2 gap-3 border-y border-slate-200 py-3">
        <Fact label="Value">{formatMoney(d.value)}</Fact>
        <Fact label={closed ? "Closed" : "Expected close"} warn={overdue}>
          {closed && d.closedAt ? formatDate(d.closedAt) : d.expectedCloseDate ? `${formatDate(dateOnly(d.expectedCloseDate))}${overdue ? ", overdue" : ""}` : null}
        </Fact>
        <Fact label="Owner">{d.owner.name}</Fact>
        <Fact label="Lead">{d.lead.canOpen === false ? d.lead.name : <Link className={link} href={`/leads/${d.lead.id}`}>{d.lead.name}</Link>}</Fact>
        <Fact label="Company">{d.company && <Link className={link} href={`/companies/${d.company.id}`}>{d.company.name}</Link>}</Fact>
        <Fact label="Contact">{d.contact && <Link className={link} href={`/contacts/${d.contact.id}`}>{d.contact.firstName} {d.contact.lastName}</Link>}</Fact>
      </div>

      <section className="mt-4">
        <h2 className="flex min-h-[26px] items-center text-sm font-semibold">Stage history<span className="ml-1.5 font-normal text-slate-400">{d.history.length}</span></h2>
        <ul>
          {d.history.map((h) => (
            <li key={h.id} className="grid grid-cols-[1fr_auto] gap-2.5 border-b border-slate-100 py-[7px] text-slate-700 last:border-b-0">
              <span>{h.fromStage ? `${STAGE_LABEL[h.fromStage]} to ${STAGE_LABEL[h.toStage]}` : `Created as ${STAGE_LABEL[h.toStage]}`}</span>
              <span className="whitespace-nowrap text-xs text-slate-400">{h.changedBy.name}, {formatRelative(h.changedAt)}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-4 space-y-4">
        <TasksCard tasks={d.tasks} link={{ dealId: d.id }} onChanged={changed} canAdd={!archived} />
        <ActivityFeed activities={d.activities} parent={{ dealId: d.id }} onAdded={deal.reload} readOnly={archived} />
      </div>

      <DealFormModal open={editing} deal={d} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); toast("Deal saved"); changed(); }} />
      <ConfirmDialog
        open={confirming}
        title="Archive this deal?"
        message={`${d.title} will be removed from the deals table and board. You can restore it from the archived view.`}
        confirmLabel="Archive"
        busy={busy}
        onConfirm={() => setArchived(true)}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
