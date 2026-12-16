import { BadRequestException } from '@nestjs/common';
import { assertLinksUsable, CONTACT_COMPANY_MISMATCH } from './links';

type Current = { companyId: string | null; contactId: string | null };
const NONE: Current = { companyId: null, contactId: null };

describe('assertLinksUsable', () => {
  let companies: Record<string, { archivedAt: Date | null }>;
  let contacts: Record<string, { archivedAt: Date | null; companyId: string | null }>;
  let prisma: any;

  beforeEach(() => {
    companies = { acme: { archivedAt: null }, globex: { archivedAt: null }, old: { archivedAt: new Date() } };
    contacts = {
      al: { archivedAt: null, companyId: 'acme' }, free: { archivedAt: null, companyId: null }, gone: { archivedAt: new Date(), companyId: null },
    };
    prisma = {
      company: { findUnique: jest.fn(async ({ where }: any) => companies[where.id] ?? null) },
      contact: { findUnique: jest.fn(async ({ where }: any) => contacts[where.id] ?? null) },
    };
  });
  const check = (dto: object, current: Current = NONE) => assertLinksUsable(prisma, dto, current);

  it('passes with nothing to check', async () => {
    await expect(check({})).resolves.toBeUndefined();
    expect(prisma.company.findUnique).not.toHaveBeenCalled();
    expect(prisma.contact.findUnique).not.toHaveBeenCalled();
  });

  it('unknown company or contact: 400 not found', async () => {
    await expect(check({ companyId: 'nope' })).rejects.toThrow('Company not found');
    await expect(check({ contactId: 'nope' })).rejects.toThrow('Contact not found');
  });

  it('archived company or contact: 400, unless the record already had it', async () => {
    await expect(check({ companyId: 'old' })).rejects.toThrow('This company is archived. Restore it first.');
    await expect(check({ contactId: 'gone' })).rejects.toThrow('This contact is archived. Restore it first.');
    await expect(check({ companyId: 'old' }, { companyId: 'old', contactId: null })).resolves.toBeUndefined();
    await expect(check({ contactId: 'gone' }, { companyId: null, contactId: 'gone' })).resolves.toBeUndefined();
  });

  it('contact and company must agree, using what the record already has for the one not sent', async () => {
    await expect(check({ companyId: 'globex', contactId: 'al' })).rejects.toThrow(CONTACT_COMPANY_MISMATCH);
    await expect(check({ companyId: 'acme', contactId: 'al' })).resolves.toBeUndefined();
    await expect(check({ companyId: 'globex', contactId: 'free' })).resolves.toBeUndefined();
    await expect(check({ companyId: 'globex' }, { companyId: 'acme', contactId: 'al' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(check({ contactId: 'al' }, { companyId: 'globex', contactId: null })).rejects.toThrow(CONTACT_COMPANY_MISMATCH);
  });

  it('is not checked when the request touches neither link', async () => {
    await expect(check({}, { companyId: 'globex', contactId: 'al' })).resolves.toBeUndefined();
    expect(prisma.contact.findUnique).not.toHaveBeenCalled();
  });

  it('clearing a link is always fine', async () => {
    await expect(check({ companyId: null, contactId: null }, { companyId: 'acme', contactId: 'al' })).resolves.toBeUndefined();
    await expect(check({ companyId: null }, { companyId: 'acme', contactId: 'al' })).resolves.toBeUndefined();
  });
});
