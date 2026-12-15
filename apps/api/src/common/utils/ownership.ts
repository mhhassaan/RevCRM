import { ForbiddenException } from '@nestjs/common';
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

/**
 * Shared directory rule (companies / contacts): everyone can read, but a rep may only
 * change records they created. Admin may change anything.
 */
export function assertCanModify(
  record: { createdById: string },
  user: Pick<AuthUser, 'id' | 'role'>,
  what: string,
): void {
  if (user.role !== Role.ADMIN && record.createdById !== user.id) {
    throw new ForbiddenException(`You can only edit ${what} you created`);
  }
}
