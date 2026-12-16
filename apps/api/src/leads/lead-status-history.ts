import { LeadStatus, Prisma } from '@prisma/client';

/**
 * Append one row to a lead's status history. Always called inside the transaction that changes
 * (or creates) the lead, so the history can never disagree with the lead.
 * `from` is null when the lead was just created; `changedById` is the acting user.
 */
export function recordLeadStatus(
  tx: Prisma.TransactionClient,
  leadId: string,
  from: LeadStatus | null,
  to: LeadStatus,
  changedById: string | null,
) {
  return tx.leadStatusHistory.create({ data: { leadId, fromStatus: from, toStatus: to, changedById } });
}
