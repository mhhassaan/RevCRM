import { Role } from '@prisma/client';
import { AuthUser } from '../decorators/current-user.decorator';

/**
 * Prisma where-fragment limiting rows to what the user may see.
 * Admin: everything ({}). Rep: only rows they own.
 * Usage: prisma.lead.findMany({ where: { ...ownerScope(user), status } })
 * Use a different field for other models, e.g. ownerScope(user, 'assigneeId') for tasks.
 */
export function ownerScope(user: Pick<AuthUser, 'id' | 'role'>, field = 'ownerId'): Record<string, string> {
  return user.role === Role.ADMIN ? {} : { [field]: user.id };
}
