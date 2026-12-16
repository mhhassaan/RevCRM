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
 * Can this user open / change a record owned by `ownerId`? Same rule as ownerScope, for a row already loaded:
 * admin yes, a rep only their own. Detail pages use it to mark linked deals and tasks the viewer cannot open,
 * so the web shows them as plain text instead of a link that would answer 404.
 */
export function canAccessOwned(user: Pick<AuthUser, 'id' | 'role'>, ownerId: string | null | undefined): boolean {
  return user.role === Role.ADMIN || ownerId === user.id;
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
