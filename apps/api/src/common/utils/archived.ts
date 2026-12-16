import { BadRequestException } from '@nestjs/common';

/** Archived records are read-only until restored: the one message every write path uses. */
export function archivedMessage(what: string): string {
  return `This ${what} is archived. Restore it first.`;
}

/** 400 when the record is archived. Archive and restore themselves never call this. */
export function assertNotArchived(record: { archivedAt: Date | null } | null | undefined, what: string): void {
  if (record?.archivedAt) throw new BadRequestException(archivedMessage(what));
}
