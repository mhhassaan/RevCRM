import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { pageArgs, paginated } from '../common/dto/pagination.dto';
import { assertCanModify, ownerScope } from '../common/utils/ownership';
import { withNumericValue } from '../common/utils/decimal';
import { capRows, CsvExport, EXPORT_FETCH_ROWS, isoDate } from '../common/utils/csv-export';
import { CsvColumn, toCsv } from '../common/utils/csv';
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
    return { ...contact, deals: contact.deals.map(withNumericValue), canEdit };
  }

  async create(dto: CreateContactDto, user: AuthUser) {
    await this.assertCompanyExists(dto.companyId);
    return this.prisma.contact.create({
      data: { ...dto, createdById: user.id },
      include: { company: { select: { id: true, name: true } } },
    });
  }

  async update(id: string, dto: UpdateContactDto, user: AuthUser) {
    await this.findEditableOrThrow(id, user);
    await this.assertCompanyExists(dto.companyId);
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

  private async assertCompanyExists(companyId?: string | null) {
    if (!companyId) return;
    const company = await this.prisma.company.findUnique({ where: { id: companyId } });
    if (!company) throw new BadRequestException('Company not found');
  }
}
