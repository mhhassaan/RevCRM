import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { pageArgs, paginated } from '../common/dto/pagination.dto';
import { assertCanModify, ownerScope } from '../common/utils/ownership';
import { withNumericValue } from '../common/utils/decimal';
import { capRows, CsvExport, EXPORT_FETCH_ROWS, isoDate } from '../common/utils/csv-export';
import { CsvColumn, toCsv } from '../common/utils/csv';
import {
  ImportColumn, ImportCsvDto, foldName, ImportOutcome, ImportRecord, RowResult, runCsvImport, validateWithDto,
} from '../common/utils/csv-import';
import { CreateCompanyDto, UpdateCompanyDto } from './dto/create-company.dto';
import { ExportCompaniesDto } from './dto/export-companies.dto';
import { ListCompaniesDto } from './dto/list-companies.dto';

type CompanyExportRow = Prisma.CompanyGetPayload<{ include: { _count: { select: { contacts: true } } } }>;

const COMPANY_CSV_COLUMNS: CsvColumn<CompanyExportRow>[] = [
  { header: 'Name', value: (c) => c.name },
  { header: 'Website', value: (c) => c.website },
  { header: 'Industry', value: (c) => c.industry },
  { header: 'Contacts', value: (c) => c._count.contacts },
  { header: 'Archived', value: (c) => (c.archivedAt ? 'Yes' : 'No') },
  { header: 'Created', value: (c) => isoDate(c.createdAt) },
];

const COMPANY_IMPORT_COLUMNS: ImportColumn[] = [
  { key: 'name', header: 'Name', required: true, aliases: ['Company', 'Company name'] },
  { key: 'website', header: 'Website', aliases: ['URL', 'Web site', 'Domain'] },
  { key: 'industry', header: 'Industry', aliases: ['Sector'] },
  { key: 'contacts', header: 'Contacts', ignored: true },
  { key: 'archived', header: 'Archived', ignored: true },
  { key: 'created', header: 'Created', ignored: true },
];
const COMPANY_PREVIEW_COLUMNS = ['Name', 'Website', 'Industry'];

@Injectable()
export class CompaniesService {
  constructor(private prisma: PrismaService) {}

  /** THE filter -> WHERE rule for company lists (shared directory, no ownership). Used by list() and exportCsv(). */
  buildWhere(q: ExportCompaniesDto): Prisma.CompanyWhereInput {
    return {
      ...(q.includeArchived ? {} : { archivedAt: null }),
      ...(q.search?.trim() && {
        OR: [
          { name: { contains: q.search.trim(), mode: 'insensitive' } },
          { website: { contains: q.search.trim(), mode: 'insensitive' } },
          { industry: { contains: q.search.trim(), mode: 'insensitive' } },
        ],
      }),
    };
  }

  private orderBy(q: ExportCompaniesDto): Prisma.CompanyOrderByWithRelationInput[] {
    return [{ [q.sortBy]: q.sortOrder }, { id: 'asc' }];
  }

  /** Shared directory: every signed-in user can list all companies. */
  async list(q: ListCompaniesDto) {
    const where = this.buildWhere(q);
    const [rows, total] = await Promise.all([
      this.prisma.company.findMany({
        where,
        orderBy: this.orderBy(q),
        include: { _count: { select: { contacts: true } } },
        ...pageArgs(q),
      }),
      this.prisma.company.count({ where }),
    ]);
    return paginated(rows, total, q.page, q.pageSize);
  }

  /** CSV of the same rows as list() (all pages, capped). */
  async exportCsv(q: ExportCompaniesDto): Promise<CsvExport> {
    const found = await this.prisma.company.findMany({
      where: this.buildWhere(q),
      orderBy: this.orderBy(q),
      include: { _count: { select: { contacts: true } } },
      take: EXPORT_FETCH_ROWS,
    });
    const { rows, truncated } = capRows(found);
    return { csv: toCsv(COMPANY_CSV_COLUMNS, rows), truncated };
  }

  /**
   * Validate (dryRun) or import a CSV of companies. Rows use the CreateCompanyDto rules; a name that
   * repeats in the file or already exists is a row error. All-or-nothing; the importer becomes createdBy.
   */
  async importCsv(dto: ImportCsvDto, user: AuthUser): Promise<ImportOutcome> {
    return runCsvImport<CreateCompanyDto>({
      dto,
      columns: COMPANY_IMPORT_COLUMNS,
      previewColumns: COMPANY_PREVIEW_COLUMNS,
      noun: 'company',
      rows: (records) => this.checkRows(records),
      commit: async (rows) => {
        await this.prisma.company.createMany({ data: rows.map((r) => ({ ...r, createdById: user.id })) });
      },
    });
  }

  private async checkRows(records: ImportRecord[]): Promise<RowResult<CreateCompanyDto>[]> {
    const existing = await this.prisma.company.findMany({ select: { name: true } });
    const existingNames = new Set(existing.map((c) => foldName(c.name)));
    const seen = new Map<string, number>();
    return records.map((rec) => {
      const c = rec.cells;
      const { dto, errors } = validateWithDto(
        CreateCompanyDto,
        { name: c.name, website: c.website || undefined, industry: c.industry || undefined },
        { name: 'Name', website: 'Website', industry: 'Industry' },
      );
      if (dto.name) {
        const key = foldName(dto.name);
        const first = seen.get(key);
        if (first) errors.push({ column: 'Name', message: `Duplicate name: "${dto.name}" is already used in row ${first}.` });
        else seen.set(key, rec.row);
        if (existingNames.has(key)) errors.push({ column: 'Name', message: `A company named "${dto.name}" already exists.` });
      }
      return { row: rec.row, errors, data: dto, values: { Name: dto.name ?? '', Website: dto.website ?? '', Industry: dto.industry ?? '' } };
    });
  }

  async get(id: string, user: AuthUser) {
    const company = await this.prisma.company.findUnique({
      where: { id },
      include: {
        createdBy: { select: { id: true, name: true } },
        contacts: {
          where: { archivedAt: null },
          select: { id: true, firstName: true, lastName: true, email: true, jobTitle: true },
          orderBy: { lastName: 'asc' },
        },
        // Related leads/deals are NOT shared: a rep only sees the ones they own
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
      },
    });
    if (!company) throw new NotFoundException('Company not found');
    return {
      ...company,
      deals: company.deals.map(withNumericValue),
      canEdit: this.canEdit(company, user),
    };
  }

  create(dto: CreateCompanyDto, user: AuthUser) {
    return this.prisma.company.create({ data: { ...dto, createdById: user.id } });
  }

  async update(id: string, dto: UpdateCompanyDto, user: AuthUser) {
    await this.findEditableOrThrow(id, user);
    return this.prisma.company.update({ where: { id }, data: dto });
  }

  async setArchived(id: string, user: AuthUser, archived: boolean) {
    await this.findEditableOrThrow(id, user);
    return this.prisma.company.update({ where: { id }, data: { archivedAt: archived ? new Date() : null } });
  }

  /** 404 if missing, 403 if a rep tries to touch someone else's company. */
  private async findEditableOrThrow(id: string, user: AuthUser) {
    const company = await this.prisma.company.findUnique({ where: { id } });
    if (!company) throw new NotFoundException('Company not found');
    assertCanModify(company, user, 'companies');
    return company;
  }

  private canEdit(company: { createdById: string }, user: AuthUser) {
    try {
      assertCanModify(company, user, 'companies');
      return true;
    } catch {
      return false;
    }
  }
}
