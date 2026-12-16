import { Prisma } from '@prisma/client';

/**
 * Tasks on an archived lead or deal are not open work: nobody can act on them until the record is
 * restored. The Upcoming, Overdue and Open task views and the dashboard task counts leave them out
 * (the All and Completed views still list them). Tasks linked to neither a lead nor a deal always pass.
 */
export const NOT_ON_ARCHIVED_RECORD: Prisma.TaskWhereInput = {
  NOT: { OR: [{ lead: { archivedAt: { not: null } } }, { deal: { archivedAt: { not: null } } }] },
};
