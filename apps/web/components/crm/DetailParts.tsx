import Link from "next/link";
import type { ReactNode } from "react";
import { Dot } from "@/components/ui";
import { formatMoney, PRIORITY_LABEL, STAGE_COLOR, STAGE_LABEL, STATUS_COLOR, STATUS_LABEL } from "@/lib/format";
import type { ContactSummary, DealSummary, LeadSummary } from "@/lib/types";

export const linkCls = "text-indigo-600 hover:underline";

/** Small label above a value, used in the facts grid of detail panes. */
export function Fact({ label, children, warn, wrap }: { label: string; children?: ReactNode; warn?: boolean; wrap?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="text-[11.5px] text-slate-500">{label}</div>
      <div className={`mt-px ${wrap ? "break-words" : "truncate"} font-medium ${warn ? "text-warn" : ""}`}>{children || <span className="font-normal text-slate-400">None</span>}</div>
    </div>
  );
}

/** Section with a bold title, a muted count and an optional action on the right. */
export function Section({ title, count, actions, empty, children }: { title: string; count?: number; actions?: ReactNode; empty?: string; children?: ReactNode }) {
  return (
    <section className="mt-5">
      <h2 className="flex min-h-[26px] items-center justify-between gap-2 text-sm font-semibold">
        <span>{title}{count !== undefined && <span className="ml-1.5 font-normal text-slate-400">{count}</span>}</span>
        {actions}
      </h2>
      {count === 0 && empty ? <p className="py-2 text-slate-500">{empty}</p> : children}
    </section>
  );
}

const row = "flex items-center justify-between gap-3 border-b border-slate-100 py-[9px] last:border-b-0";

export function DealRows({ deals }: { deals: DealSummary[] }) {
  return (
    <ul>
      {deals.map((d) => (
        <li key={d.id} className={row}>
          <Link href={`/deals/${d.id}`} className={`min-w-0 truncate font-medium ${linkCls}`}>{d.title}</Link>
          <span className="flex shrink-0 items-center gap-4">
            <span className="flex items-center gap-1.5 text-slate-500"><Dot color={STAGE_COLOR[d.stage]} />{STAGE_LABEL[d.stage]}</span>
            <span className="w-20 text-right font-semibold">{formatMoney(d.value)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function LeadRows({ leads }: { leads: LeadSummary[] }) {
  return (
    <ul>
      {leads.map((l) => (
        <li key={l.id} className={row}>
          <Link href={`/leads/${l.id}`} className={`min-w-0 truncate font-medium ${linkCls}`}>{l.name}</Link>
          <span className="flex shrink-0 items-center gap-4 text-slate-500">
            <span className="flex items-center gap-1.5"><Dot color={STATUS_COLOR[l.status]} />{STATUS_LABEL[l.status]}</span>
            <span>{PRIORITY_LABEL[l.priority]} priority</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function ContactRows({ contacts }: { contacts: ContactSummary[] }) {
  return (
    <ul>
      {contacts.map((c) => (
        <li key={c.id} className={row}>
          <Link href={`/contacts/${c.id}`} className={`min-w-0 truncate font-medium ${linkCls}`}>{c.firstName} {c.lastName}</Link>
          <span className="flex shrink-0 items-center gap-4 text-slate-500">
            <span>{c.jobTitle}</span>
            <span>{c.email}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
