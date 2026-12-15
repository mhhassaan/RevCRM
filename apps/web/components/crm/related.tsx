import Link from "next/link";
import { Card } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import type { ContactSummary, DealSummary, LeadSummary } from "@/lib/types";
import { PriorityBadge, StageBadge, StatusBadge } from "./badges";
import { faAddressBook, faBullseye, faHandshake } from "@fortawesome/free-solid-svg-icons";

const Empty = ({ text }: { text: string }) => <p className="text-sm text-slate-500">{text}</p>;
const linkCls = "font-medium text-slate-900 hover:text-indigo-600 hover:underline";

/** Read-only lists of records related to a company / contact / lead. */
export function RelatedLeads({ leads }: { leads: LeadSummary[] }) {
  return (
    <Card title={`Leads (${leads.length})`} icon={faBullseye}>
      {leads.length === 0 ? <Empty text="No leads you can see." /> : (
        <ul className="divide-y divide-slate-100">
          {leads.map((l) => (
            <li key={l.id} className="flex items-center justify-between py-2.5 text-sm">
              <Link href={`/leads/${l.id}`} className={linkCls}>{l.name}</Link>
              <span className="flex items-center gap-3"><StatusBadge status={l.status} /><PriorityBadge priority={l.priority} /></span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function RelatedDeals({ deals }: { deals: DealSummary[] }) {
  return (
    <Card title={`Deals (${deals.length})`} icon={faHandshake}>
      {deals.length === 0 ? <Empty text="No deals yet." /> : (
        <ul className="divide-y divide-slate-100">
          {deals.map((d) => (
            <li key={d.id} className="flex items-center justify-between py-2.5 text-sm">
              <Link href={`/deals/${d.id}`} className={linkCls}>{d.title}</Link>
              <span className="flex items-center gap-3"><StageBadge stage={d.stage} /><span className="w-20 text-right font-medium text-slate-900">{formatMoney(d.value)}</span></span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function RelatedContacts({ contacts }: { contacts: ContactSummary[] }) {
  return (
    <Card title={`Contacts (${contacts.length})`} icon={faAddressBook}>
      {contacts.length === 0 ? <Empty text="No contacts at this company yet." /> : (
        <ul className="divide-y divide-slate-100">
          {contacts.map((c) => (
            <li key={c.id} className="flex items-center justify-between py-2.5 text-sm">
              <Link href={`/contacts/${c.id}`} className={linkCls}>{c.firstName} {c.lastName}</Link>
              <span className="text-slate-500">{c.jobTitle ?? c.email ?? ""}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
