"use client";
import type { ReactNode } from "react";
import { ContactForm } from "@/components/crm/ContactForm";
import { MasterLayout, type MasterConfig } from "@/components/crm/MasterLayout";
import type { Contact } from "@/lib/types";

const config: MasterConfig<Contact> = {
  title: "Contacts",
  noun: "contact",
  basePath: "/contacts",
  searchPlaceholder: "Search name, company, email, phone",
  newLabel: "New contact",
  extraParams: ["companyId"],
  columns: "minmax(0,1.2fr) minmax(0,1fr)",
  nameOf: (c) => `${c.firstName} ${c.lastName}`,
  renderRow: (c) => (
    <>
      <span className="truncate font-medium text-slate-900">{c.firstName} {c.lastName}{c.archivedAt && <span className="ml-2 text-xs font-normal text-slate-500">Archived</span>}</span>
      <span className="truncate text-slate-500">{c.company?.name ?? ""}</span>
    </>
  ),
  form: (p) => <ContactForm {...p} />,
};

export default function ContactsLayout({ children }: { children: ReactNode }) {
  return <MasterLayout config={config}>{children}</MasterLayout>;
}
