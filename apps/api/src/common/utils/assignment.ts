import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser } from '../decorators/current-user.decorator';

/**
 * Decide which user a deal / task is assigned to (deals: "owner", tasks: "assignee").
 *  - Rep: always themselves. Sending someone else's id is a 403.
 *  - Admin: the requested user (must exist and be ACTIVE); if not requested, `fallback`
 *    (e.g. the current value on update) or the admin themselves.
 * `prisma` is only used for the admin lookup, so a tiny structural type keeps it easy to mock.
 */
export async function resolveAssignedUser(
  prisma: { user: { findUnique(args: { where: { id: string } }): Promise<{ id: string; isActive: boolean } | null> } },
  requested: string | undefined,
  user: Pick<AuthUser, 'id' | 'role'>,
  fallback: string | null | undefined,
  what: string, // e.g. "deal" / "task" - only used in error messages
): Promise<string> {
  if (user.role !== Role.ADMIN) {
    if (requested !== undefined && requested !== user.id) {
      throw new ForbiddenException(`Only an admin can assign a ${what} to another user`);
    }
    return fallback ?? user.id;
  }
  if (requested === undefined) return fallback ?? user.id;
  const target = await prisma.user.findUnique({ where: { id: requested } });
  if (!target) throw new BadRequestException('User not found');
  if (!target.isActive) throw new BadRequestException(`Cannot assign a ${what} to an inactive user`);
  return target.id;
}
