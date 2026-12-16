"use client";
import type { ReactNode } from "react";
import { CompanyForm } from "@/components/crm/CompanyForm";
import { MasterLayout, type MasterConfig } from "@/components/crm/MasterLayout";
import type { Company } from "@/lib/types";

const config: MasterConfig<Company> = {
  title: "Companies",
  noun: "company",
  basePath: "/companies",
  searchPlaceholder: "Search name, website, industry",
  newLabel: "New company",
  columns: "minmax(0,1.2fr) minmax(0,1fr) 28px",
  formWidth: "max-w-md",
  nameOf: (c) => c.name,
  renderRow: (c) => (
    <>
      <span className="truncate font-medium text-slate-900">{c.name}{c.archivedAt && <span className="ml-2 text-xs font-normal text-slate-500">Archived</span>}</span>
      <span className="truncate text-slate-500">{c.industry ?? ""}</span>
      <span className="text-right text-slate-500" title="Contacts">{c._count?.contacts ?? ""}</span>
    </>
  ),
  form: (p) => <CompanyForm {...p} />,
};

export default function CompaniesLayout({ children }: { children: ReactNode }) {
  return <MasterLayout config={config}>{children}</MasterLayout>;
}
