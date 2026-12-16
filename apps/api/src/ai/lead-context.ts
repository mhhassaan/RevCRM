import { LeadStatus, Priority, LeadSource, ActivityType, DealStage, Prisma } from '@prisma/client';
import { ACTIVITY_TYPE_LABEL, PRIORITY_LABEL, SOURCE_LABEL, STAGE_LABEL, STATUS_LABEL } from '../common/utils/labels';
import { zonedDate } from '../common/utils/timezone';

/** The lead plus the related rows AiService loads for it. */
export interface LeadForAi {
  name: string;
  companyName: string | null;
  company: { name: string; industry: string | null } | null;
  status: LeadStatus;
  priority: Priority;
  source: LeadSource;
  notes: string | null;
  owner: { name: string } | null;
  activities: { type: ActivityType; body: string; createdAt: Date }[];
  deals: { title: string; stage: DealStage; value: Prisma.Decimal | number; expectedCloseDate: Date | null }[];
  tasks: { title: string; dueDate: Date }[];
}

/** Timestamps: local day in the workspace time zone. Date-only values (expected close) stay UTC days. */
const day = (d: Date) => zonedDate(d);
const dateOnly = (d: Date) => d.toISOString().slice(0, 10);
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}...` : s);

/**
 * Builds the text we send to the AI provider. DATA MINIMISATION: it contains only what is
 * needed to write a useful summary/email: name, company, status, priority, source, notes,
 * up to 10 recent activities, deals, open tasks and the owner's FIRST name.
 * It deliberately EXCLUDES email addresses and phone numbers (lead and contact), and ids.
 * Pure function: no database or network, so it is easy to unit test.
 */
export function buildLeadContext(lead: LeadForAi): string {
  const lines: string[] = [];
  lines.push(`Lead name: ${lead.name}`);
  const company = lead.company
    ? `${lead.company.name}${lead.company.industry ? ` (industry: ${lead.company.industry})` : ''}`
    : lead.companyName;
  lines.push(`Company: ${company || 'unknown'}`);
  lines.push(`Status: ${STATUS_LABEL[lead.status]}`);
  lines.push(`Priority: ${PRIORITY_LABEL[lead.priority]}`);
  lines.push(`Source: ${SOURCE_LABEL[lead.source]}`);
  lines.push(`Owner (sales rep) first name: ${lead.owner?.name.trim().split(/\s+/)[0] || 'unknown'}`);
  lines.push(`Notes: ${lead.notes?.trim() ? cut(lead.notes.trim(), 1500) : 'none'}`);

  const activities = [...lead.activities].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, 10);
  lines.push('Recent activity (newest first):');
  if (!activities.length) lines.push('- none');
  for (const a of activities) lines.push(`- [${ACTIVITY_TYPE_LABEL[a.type]} ${day(a.createdAt)}] ${cut(a.body.trim(), 300)}`);

  lines.push('Deals:');
  if (!lead.deals.length) lines.push('- none');
  for (const d of lead.deals) {
    lines.push(`- ${d.title}, stage ${STAGE_LABEL[d.stage]}, value ${Number(d.value)}, expected close ${d.expectedCloseDate ? dateOnly(d.expectedCloseDate) : 'unknown'}`);
  }

  lines.push('Open tasks:');
  if (!lead.tasks.length) lines.push('- none');
  for (const t of lead.tasks) lines.push(`- ${t.title}, due ${day(t.dueDate)}`);
  return lines.join('\n');
}
