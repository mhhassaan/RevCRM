import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser } from '../decorators/current-user.decorator';

/**
 * Decide which user a deal / task is assigned to (deals: "owner", tasks: "assignee").
 *  - Rep: always themselves. Sending someone else's id is a 403.
 *  - Admin: the requested user (must exist and be ACTIVE); if not requested, `fallback`
 *    (e.g. the current value on update) or the admin themselves.
 *
 * Inactive users: nobody new is given work, but nothing breaks for work they already have.
 *  - Re-sending the id the record already has (`fallback` on an update) is not a change, so it is not
 *    checked: an admin can save a deal whose owner has since been deactivated.
 *  - With `fallbackIsDefault` the fallback is a suggestion for a NEW record (a deal's default owner is its
 *    lead's owner), not a current value: it is used only while that user is active, otherwise the admin.
 * `prisma` is only used for lookups, so a tiny structural type keeps it easy to mock.
 */
export async function resolveAssignedUser(
  prisma: { user: { findUnique(args: { where: { id: string } }): Promise<{ id: string; isActive: boolean } | null> } },
  requested: string | undefined,
  user: Pick<AuthUser, 'id' | 'role'>,
  fallback: string | null | undefined,
  what: string, // e.g. "deal" / "task" - only used in error messages
  opts: { fallbackIsDefault?: boolean } = {},
): Promise<string> {
  if (user.role !== Role.ADMIN) {
    if (requested !== undefined && requested !== user.id) {
      throw new ForbiddenException(`Only an admin can assign a ${what} to another user`);
    }
    return fallback ?? user.id;
  }
  if (requested === undefined) {
    if (opts.fallbackIsDefault && fallback && fallback !== user.id) {
      const suggested = await prisma.user.findUnique({ where: { id: fallback } });
      return suggested?.isActive ? suggested.id : user.id;
    }
    return fallback ?? user.id;
  }
  if (!opts.fallbackIsDefault && requested === fallback) return requested; // unchanged: not validated again
  const target = await prisma.user.findUnique({ where: { id: requested } });
  if (!target) throw new BadRequestException('User not found');
  if (!target.isActive) throw new BadRequestException(`Cannot assign a ${what} to an inactive user`);
  return target.id;
}
