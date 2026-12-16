import { BadRequestException } from '@nestjs/common';
import { archivedMessage } from './archived';

type Links = { companyId?: string | null; contactId?: string | null };

/** The slice of PrismaService the link check needs, so it is easy to mock. */
interface LinkLookups {
  company: { findUnique(args: { where: { id: string }; select: { archivedAt: true } }): Promise<{ archivedAt: Date | null } | null> };
  contact: { findUnique(args: { where: { id: string }; select: { archivedAt: true; companyId: true } }): Promise<{ archivedAt: Date | null; companyId: string | null } | null> };
}

export const CONTACT_COMPANY_MISMATCH = 'The contact does not work at that company.';

/**
 * Checks the company / contact a lead or deal points at:
 *  - they exist (400 "Company not found" / "Contact not found", not a database error)
 *  - they are not archived. A link that did not change (same id as `current`) is not checked, so
 *    re-saving a record that already points at a since-archived company still works.
 *  - they agree: when both are set (what was sent merged with what the record has now) and the contact
 *    works at a company, it must be the chosen company. A contact with no company fits any company.
 *    Checked only when the request touches one of the two links, so saving other fields of an older,
 *    inconsistent record is not blocked.
 * `dto` holds what the request sent (undefined = not sent); `current` what the record has now.
 */
export async function assertLinksUsable(prisma: LinkLookups, dto: Links, current: { companyId: string | null; contactId: string | null }): Promise<void> {
  const touched = dto.companyId !== undefined || dto.contactId !== undefined;
  const companyId = dto.companyId !== undefined ? dto.companyId : current.companyId;
  const contactId = dto.contactId !== undefined ? dto.contactId : current.contactId;

  const [company, contact] = await Promise.all([
    dto.companyId ? prisma.company.findUnique({ where: { id: dto.companyId }, select: { archivedAt: true } }) : true,
    touched && contactId ? prisma.contact.findUnique({ where: { id: contactId }, select: { archivedAt: true, companyId: true } }) : true,
  ]);
  if (!company) throw new BadRequestException('Company not found');
  if (!contact) throw new BadRequestException('Contact not found');
  if (company !== true && company.archivedAt && dto.companyId !== current.companyId) {
    throw new BadRequestException(archivedMessage('company'));
  }
  if (contact !== true && contact.archivedAt && dto.contactId && dto.contactId !== current.contactId) {
    throw new BadRequestException(archivedMessage('contact'));
  }
  if (touched && companyId && contact !== true && contact.companyId && contact.companyId !== companyId) {
    throw new BadRequestException(CONTACT_COMPANY_MISMATCH);
  }
}
