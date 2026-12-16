import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { pageArgs, paginated } from '../common/dto/pagination.dto';
import { assertCanModify, canAccessOwned, ownerScope } from '../common/utils/ownership';
import { withNumericValue } from '../common/utils/decimal';
import { assertNotArchived } from '../common/utils/archived';
import { capRows, CsvExport, EXPORT_FETCH_ROWS, isoDate } from '../common/utils/csv-export';
import { CsvColumn, toCsv } from '../common/utils/csv';
import {
  ImportColumn, ImportCsvDto, foldName, ImportOutcome, ImportRecord, RowResult, runCsvImport, validateWithDto,
} from '../common/utils/csv-import';
import { CreateContactDto, UpdateContactDto } from './dto/create-contact.dto';
import { ExportContactsDto } from './dto/export-contacts.dto';
import { ListContactsDto } from './dto/list-contacts.dto';

type ContactExportRow = Prisma.ContactGetPayload<{ include: { company: { select: { id: true; name: true } } } }>;

const CONTACT_CSV_COLUMNS: CsvColumn<ContactExportRow>[] = [
  { header: 'First name', value: (c) => c.firstName },
  { header: 'Last name', value: (c) => c.lastName },
  { header: 'Email', value: (c) => c.email },
  { header: 'Phone', value: (c) => c.phone },
  { header: 'Job title', value: (c) => c.jobTitle },
  { header: 'Company', value: (c) => c.company?.name },
  { header: 'Archived', value: (c) => (c.archivedAt ? 'Yes' : 'No') },
  { header: 'Created', value: (c) => isoDate(c.createdAt) },
];

const CONTACT_IMPORT_COLUMNS: ImportColumn[] = [
  { key: 'firstName', header: 'First name', required: true, aliases: ['Firstname', 'First', 'Given name'] },
  { key: 'lastName', header: 'Last name', required: true, aliases: ['Lastname', 'Last', 'Surname', 'Family name'] },
  { key: 'email', header: 'Email', aliases: ['E-mail', 'Email address'] },
  { key: 'phone', header: 'Phone', aliases: ['Telephone', 'Mobile', 'Phone number'] },
  { key: 'jobTitle', header: 'Job title', aliases: ['Title', 'Position', 'Role'] },
  { key: 'company', header: 'Company', aliases: ['Company name', 'Organization', 'Organisation'] },
  { key: 'archived', header: 'Archived', ignored: true },
  { key: 'created', header: 'Created', ignored: true },
];
const CONTACT_PREVIEW_COLUMNS = ['First name', 'Last name', 'Email', 'Phone', 'Job title', 'Company'];

@Injectable()
export class ContactsService {
  constructor(private prisma: PrismaService) {}

  /** THE filter -> WHERE rule for contact lists (shared directory, no ownership). Used by list() and exportCsv(). */
  buildWhere(q: ExportContactsDto): Prisma.ContactWhereInput {
    const s = q.search?.trim();
    return {
      ...(q.includeArchived ? {} : { archivedAt: null }),
      ...(q.companyId && { companyId: q.companyId }),
      ...(s && {
        OR: [
          { firstName: { contains: s, mode: 'insensitive' } },
          { lastName: { contains: s, mode: 'insensitive' } },
          { email: { contains: s, mode: 'insensitive' } },
          { phone: { contains: s, mode: 'insensitive' } },
          { company: { is: { name: { contains: s, mode: 'insensitive' } } } },
          // "Olivia Evans": every word of the term must match the first or the last name
          ...(/\s/.test(s) ? [{
            AND: s.split(/\s+/).map((w) => ({
              OR: [
                { firstName: { contains: w, mode: 'insensitive' as const } },
                { lastName: { contains: w, mode: 'insensitive' as const } },
              ],
            })),
          }] : []),
        ],
      }),
    };
  }

  private orderBy(q: ExportContactsDto): Prisma.ContactOrderByWithRelationInput[] {
    return [{ [q.sortBy]: q.sortOrder }, { id: 'asc' }];
  }

  async list(q: ListContactsDto) {
    const where = this.buildWhere(q);
    const [rows, total] = await Promise.all([
      this.prisma.contact.findMany({
        where,
        include: { company: { select: { id: true, name: true } } },
        orderBy: this.orderBy(q),
        ...pageArgs(q),
      }),
      this.prisma.contact.count({ where }),
    ]);
    return paginated(rows, total, q.page, q.pageSize);
  }

  /** CSV of the same rows as list() (all pages, capped). */
  async exportCsv(q: ExportContactsDto): Promise<CsvExport> {
    const found = await this.prisma.contact.findMany({
      where: this.buildWhere(q),
      include: { company: { select: { id: true, name: true } } },
      orderBy: this.orderBy(q),
      take: EXPORT_FETCH_ROWS,
    });
    const { rows, truncated } = capRows(found);
    return { csv: toCsv(CONTACT_CSV_COLUMNS, rows), truncated };
  }

  /**
   * Validate (dryRun) or import a CSV of contacts. Rows use the CreateContactDto rules; Company must
   * be an existing company. All-or-nothing in one transaction; the importer becomes createdBy.
   */
  async importCsv(dto: ImportCsvDto, user: AuthUser): Promise<ImportOutcome> {
    type Row = CreateContactDto;
    return runCsvImport<Row>({
      dto,
      columns: CONTACT_IMPORT_COLUMNS,
      previewColumns: CONTACT_PREVIEW_COLUMNS,
      noun: 'contact',
      rows: (records) => this.checkRows(records),
      commit: async (rows) => {
        await this.prisma.contact.createMany({ data: rows.map((r) => ({ ...r, createdById: user.id })) });
      },
    });
  }

  private async checkRows(records: ImportRecord[]): Promise<RowResult<CreateContactDto>[]> {
    const companies = await this.prisma.company.findMany({ where: { archivedAt: null }, select: { id: true, name: true } });
    const byName = new Map(companies.map((c) => [foldName(c.name), c]));
    const seenEmail = new Map<string, number>();
    return records.map((rec) => {
      const c = rec.cells;
      const errors: RowResult<unknown>['errors'] = [];
      const company = c.company ? byName.get(foldName(c.company)) : undefined;
      if (c.company && !company) {
        errors.push({ column: 'Company', message: `Company "${c.company}" does not exist. Create it first or import companies before contacts.` });
      }
      const { dto, errors: dtoErrors } = validateWithDto(
        CreateContactDto,
        {
          firstName: c.firstName, lastName: c.lastName, email: c.email || undefined, phone: c.phone || undefined,
          jobTitle: c.jobTitle || undefined, companyId: company?.id,
        },
        { firstName: 'First name', lastName: 'Last name', email: 'Email', phone: 'Phone', jobTitle: 'Job title' },
      );
      errors.push(...dtoErrors);
      if (dto.email) {
        const first = seenEmail.get(dto.email);
        if (first) errors.push({ column: 'Email', message: `Duplicate email: ${dto.email} is already used in row ${first}.` });
        else seenEmail.set(dto.email, rec.row);
      }
      return {
        row: rec.row,
        errors,
        data: dto,
        values: {
          'First name': dto.firstName ?? '', 'Last name': dto.lastName ?? '', Email: dto.email ?? '', Phone: dto.phone ?? '',
          'Job title': dto.jobTitle ?? '', Company: company?.name ?? c.company ?? '',
        },
      };
    });
  }

  async get(id: string, user: AuthUser) {
    const contact = await this.prisma.contact.findUnique({
      where: { id },
      include: {
        company: { select: { id: true, name: true } },
        createdBy: { select: { id: true, name: true } },
        // Leads/deals are private to their owner (reps) - same rule as the company page
        leads: {
          where: { archivedAt: null, ...ownerScope(user) },
          select: { id: true, name: true, status: true, priority: true, ownerId: true },
          orderBy: { createdAt: 'desc' },
        },
        deals: {
          where: { archivedAt: null, ...ownerScope(user) },
          select: { id: true, title: true, stage: true, value: true, ownerId: true },
          orderBy: { createdAt: 'desc' },
        },
        // Tasks follow the task rule: a rep sees only tasks assigned to them
        tasks: {
          where: ownerScope(user, 'assigneeId'),
          orderBy: { dueDate: 'asc' },
          include: { assignee: { select: { id: true, name: true } } },
        },
      },
    });
    if (!contact) throw new NotFoundException('Contact not found');
    let canEdit = true;
    try {
      assertCanModify(contact, user, 'contacts');
    } catch {
      canEdit = false;
    }
    return {
      ...contact,
      deals: contact.deals.map(withNumericValue),
      tasks: contact.tasks.map((t) => ({ ...t, canUpdate: canAccessOwned(user, t.assigneeId) })),
      canEdit,
    };
  }

  async create(dto: CreateContactDto, user: AuthUser) {
    await this.assertCompanyUsable(dto.companyId, null);
    return this.prisma.contact.create({
      data: { ...dto, createdById: user.id },
      include: { company: { select: { id: true, name: true } } },
    });
  }

  async update(id: string, dto: UpdateContactDto, user: AuthUser) {
    const existing = await this.findEditableOrThrow(id, user);
    await this.assertCompanyUsable(dto.companyId, existing.companyId);
    return this.prisma.contact.update({
      where: { id },
      data: dto,
      include: { company: { select: { id: true, name: true } } },
    });
  }

  async setArchived(id: string, user: AuthUser, archived: boolean) {
    await this.findEditableOrThrow(id, user);
    return this.prisma.contact.update({ where: { id }, data: { archivedAt: archived ? new Date() : null } });
  }

  private async findEditableOrThrow(id: string, user: AuthUser) {
    const contact = await this.prisma.contact.findUnique({ where: { id } });
    if (!contact) throw new NotFoundException('Contact not found');
    assertCanModify(contact, user, 'contacts');
    return contact;
  }

  /** The company must exist and not be archived (unless it is the one the contact already has). */
  private async assertCompanyUsable(companyId: string | null | undefined, currentCompanyId: string | null) {
    if (!companyId) return;
    const company = await this.prisma.company.findUnique({ where: { id: companyId }, select: { archivedAt: true } });
    if (!company) throw new BadRequestException('Company not found');
    if (companyId !== currentCompanyId) assertNotArchived(company, 'company');
  }
}
