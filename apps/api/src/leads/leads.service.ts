import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AutomationService } from '../automation/automation.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { pageArgs, paginated } from '../common/dto/pagination.dto';
import { ownerScope } from '../common/utils/ownership';
import { withNumericValue } from '../common/utils/decimal';
import { capRows, CsvExport, EXPORT_FETCH_ROWS, isoDate } from '../common/utils/csv-export';
import { CsvColumn, toCsv } from '../common/utils/csv';
import {
  ImportColumn, ImportCsvDto, foldName, ImportOutcome, ImportRecord, ImportIssue, RowResult, listLabels, matchEnum, normalizeLabel,
  runCsvImport, validateWithDto,
} from '../common/utils/csv-import';
import { PRIORITY_LABEL, SOURCE_LABEL, STATUS_LABEL } from '../common/utils/labels';
import { CreateLeadDto } from './dto/create-lead.dto';
import { ExportLeadsDto } from './dto/export-leads.dto';
import { ListLeadsDto } from './dto/list-leads.dto';
import { UpdateLeadDto } from './dto/update-lead.dto';

/** Small related-record selects used by list and detail. */
const ownerSelect = { select: { id: true, name: true } } as const;
const companySelect = { select: { id: true, name: true } } as const;

type LeadExportRow = Prisma.LeadGetPayload<{ include: { owner: typeof ownerSelect; company: typeof companySelect } }>;

const LEAD_CSV_COLUMNS: CsvColumn<LeadExportRow>[] = [
  { header: 'Name', value: (l) => l.name },
  { header: 'Email', value: (l) => l.email },
  { header: 'Phone', value: (l) => l.phone },
  { header: 'Company', value: (l) => l.company?.name ?? l.companyName },
  { header: 'Source', value: (l) => SOURCE_LABEL[l.source] },
  { header: 'Status', value: (l) => STATUS_LABEL[l.status] },
  { header: 'Priority', value: (l) => PRIORITY_LABEL[l.priority] },
  { header: 'Owner', value: (l) => l.owner?.name ?? 'Unassigned' },
  { header: 'Notes', value: (l) => l.notes },
  { header: 'Archived', value: (l) => (l.archivedAt ? 'Yes' : 'No') },
  { header: 'Created', value: (l) => isoDate(l.createdAt) },
];

const LEAD_IMPORT_COLUMNS: ImportColumn[] = [
  { key: 'name', header: 'Name', required: true, aliases: ['Full name', 'Lead name', 'Lead'] },
  { key: 'email', header: 'Email', aliases: ['E-mail', 'Email address'] },
  { key: 'phone', header: 'Phone', aliases: ['Telephone', 'Mobile', 'Phone number'] },
  { key: 'company', header: 'Company', aliases: ['Company name', 'Organization', 'Organisation'] },
  { key: 'source', header: 'Source', aliases: ['Lead source'] },
  { key: 'status', header: 'Status' },
  { key: 'priority', header: 'Priority' },
  { key: 'owner', header: 'Owner', aliases: ['Owner email', 'Assigned to'] },
  { key: 'notes', header: 'Notes', aliases: ['Note', 'Comments'] },
  { key: 'archived', header: 'Archived', ignored: true },
  { key: 'created', header: 'Created', ignored: true },
];
const LEAD_PREVIEW_COLUMNS = ['Name', 'Email', 'Phone', 'Company', 'Source', 'Status', 'Priority', 'Owner', 'Notes'];

@Injectable()
export class LeadsService {
  constructor(private prisma: PrismaService, private automation: AutomationService) {}

  // ---------- reads ----------

  /**
   * THE filter -> WHERE rule for lead lists. Shared by list() and exportCsv(), so the CSV always
   * contains exactly the rows the list shows (same ownership scope, same filters).
   */
  buildWhere(q: ExportLeadsDto, user: Pick<AuthUser, 'id' | 'role'>): Prisma.LeadWhereInput {
    const isAdmin = user.role === Role.ADMIN;
    return {
      ...ownerScope(user), // rep: ownerId = me, always
      // Only admins may filter by owner; for reps the param is ignored (scope above already wins)
      ...(isAdmin && q.ownerId && { ownerId: q.ownerId }),
      ...(q.includeArchived ? {} : { archivedAt: null }),
      ...(q.status && { status: q.status }),
      ...(q.source && { source: q.source }),
      ...(q.priority && { priority: q.priority }),
      ...(q.search?.trim() && {
        OR: [
          { name: { contains: q.search.trim(), mode: 'insensitive' } },
          { email: { contains: q.search.trim(), mode: 'insensitive' } },
        ],
      }),
    };
  }

  /** `id` as tie-breaker keeps pages (and exports) stable when many rows share the sort value. */
  private orderBy(q: ExportLeadsDto): Prisma.LeadOrderByWithRelationInput[] {
    return [{ [q.sortBy]: q.sortOrder }, { id: 'asc' }];
  }

  async list(q: ListLeadsDto, user: AuthUser) {
    const where = this.buildWhere(q, user);
    // Read-only page + count needs no transaction; Promise.all sends both queries at once
    // instead of BEGIN / q1 / q2 / COMMIT (4 sequential round trips).
    const [rows, total] = await Promise.all([
      this.prisma.lead.findMany({
        where,
        include: { owner: ownerSelect, company: companySelect },
        orderBy: this.orderBy(q),
        ...pageArgs(q),
      }),
      this.prisma.lead.count({ where }),
    ]);
    return paginated(rows, total, q.page, q.pageSize);
  }

  /** CSV of the same rows as list() (all pages, capped). */
  async exportCsv(q: ExportLeadsDto, user: AuthUser): Promise<CsvExport> {
    const found = await this.prisma.lead.findMany({
      where: this.buildWhere(q, user),
      include: { owner: ownerSelect, company: companySelect },
      orderBy: this.orderBy(q),
      take: EXPORT_FETCH_ROWS,
    });
    const { rows, truncated } = capRows(found);
    return { csv: toCsv(LEAD_CSV_COLUMNS, rows), truncated };
  }

  async get(id: string, user: AuthUser) {
    // One query: the access rule (ownerScope) is part of the WHERE; null => 404
    const lead = await this.prisma.lead.findFirst({
      where: { id, ...ownerScope(user) },
      include: {
        owner: ownerSelect,
        company: companySelect,
        contact: { select: { id: true, firstName: true, lastName: true, email: true } },
        deals: {
          where: { archivedAt: null },
          select: { id: true, title: true, stage: true, value: true, ownerId: true },
          orderBy: { createdAt: 'desc' },
        },
        activities: { orderBy: { createdAt: 'desc' }, include: { author: ownerSelect } },
        tasks: { orderBy: { dueDate: 'asc' }, include: { assignee: ownerSelect } },
      },
    });
    if (!lead) throw new NotFoundException('Lead not found');
    return { ...lead, deals: lead.deals.map(withNumericValue) };
  }

  /**
   * THE access rule for a single lead: admin can load any, a rep only their own.
   * Anything else is a 404 (we don't reveal that another rep's lead exists).
   * Archived leads are still returned so they can be viewed/restored.
   * Other modules (tasks, activities, AI) can reuse this.
   */
  async findAccessibleOrThrow(id: string, user: Pick<AuthUser, 'id' | 'role'>) {
    const lead = await this.prisma.lead.findFirst({ where: { id, ...ownerScope(user) } });
    if (!lead) throw new NotFoundException('Lead not found');
    return lead;
  }

  // ---------- writes ----------

  async create(dto: CreateLeadDto, user: AuthUser) {
    const [ownerId] = await Promise.all([this.resolveOwner(dto.ownerId, user, null), this.assertLinksExist(dto)]);
    // Same transaction as the automation, so a lead created as QUALIFIED gets its task atomically
    return this.prisma.$transaction((tx) => this.createInTx(tx, dto, ownerId, user.id));
  }

  /**
   * THE creation rule, usable inside any transaction (create() and the CSV import both call it):
   * insert the lead, then let the automation react to "created with status X".
   */
  private async createInTx(tx: Prisma.TransactionClient, dto: CreateLeadDto, ownerId: string | null, actorId: string) {
    const created = await tx.lead.create({
      data: {
        name: dto.name, email: dto.email, phone: dto.phone, companyName: dto.companyName,
        companyId: dto.companyId, contactId: dto.contactId, source: dto.source,
        status: dto.status, priority: dto.priority, notes: dto.notes, ownerId,
      },
      include: { owner: ownerSelect, company: companySelect },
    });
    await this.automation.onLeadStatusChanged(tx, {
      lead: created, previousStatus: null, newStatus: created.status, actorId,
    });
    return created;
  }

  // ---------- CSV import ----------

  /**
   * Validate (dryRun) or import a CSV of leads. Rows are checked with the CreateLeadDto rules and
   * the same owner rule as the form; committing is all-or-nothing in ONE transaction, and each lead
   * goes through createInTx so a Qualified lead gets its follow-up task exactly once.
   */
  async importCsv(dto: ImportCsvDto, user: AuthUser): Promise<ImportOutcome> {
    type Row = { dto: CreateLeadDto; ownerId: string | null };
    return runCsvImport<Row>({
      dto,
      columns: LEAD_IMPORT_COLUMNS,
      previewColumns: LEAD_PREVIEW_COLUMNS,
      noun: 'lead',
      rows: (records, warnings) => this.checkLeadRows(records, warnings, user),
      commit: async (rows) => {
        await this.prisma.$transaction(
          async (tx) => {
            for (const r of rows) await this.createInTx(tx, r.dto, r.ownerId, user.id);
          },
          { timeout: 120_000, maxWait: 10_000 },
        );
      },
    });
  }

  private async checkLeadRows(
    records: ImportRecord[],
    _warnings: ImportIssue[],
    user: AuthUser,
  ): Promise<RowResult<{ dto: CreateLeadDto; ownerId: string | null }>[]> {
    const isAdmin = user.role === Role.ADMIN;
    const [users, companies] = await Promise.all([
      this.prisma.user.findMany({ select: { id: true, name: true, email: true, isActive: true } }),
      this.prisma.company.findMany({ where: { archivedAt: null }, select: { id: true, name: true } }),
    ]);
    const companyByName = new Map(companies.map((c) => [foldName(c.name), c]));
    const seenEmail = new Map<string, number>();

    return records.map((rec): RowResult<{ dto: CreateLeadDto; ownerId: string | null }> => {
      const c = rec.cells;
      const errors: RowResult<unknown>['errors'] = [];
      const bad = (column: string, message: string) => errors.push({ column, message });

      const enumValue = <K extends string>(column: string, labels: Record<K, string>): K | undefined => {
        const raw = c[column.toLowerCase()];
        if (!raw) return undefined;
        const code = matchEnum(raw, labels);
        if (!code) bad(column, `${column} "${raw}" is not valid. Use one of: ${listLabels(labels)}.`);
        return code;
      };
      const source = enumValue('Source', SOURCE_LABEL);
      const status = enumValue('Status', STATUS_LABEL);
      const priority = enumValue('Priority', PRIORITY_LABEL);

      // Company: an existing company by name is linked, anything else stays free text
      const companyText = c.company || undefined;
      const linked = companyText ? companyByName.get(foldName(companyText)) : undefined;

      const { dto, errors: dtoErrors } = validateWithDto(
        CreateLeadDto,
        {
          name: c.name, email: c.email || undefined, phone: c.phone || undefined, notes: c.notes || undefined,
          companyName: linked ? undefined : companyText, companyId: linked?.id, source, status, priority,
        },
        { name: 'Name', email: 'Email', phone: 'Phone', companyName: 'Company', notes: 'Notes' },
      );
      errors.push(...dtoErrors);

      // Owner
      let ownerId: string | null = user.id;
      let ownerName = user.name;
      const ownerCell = c.owner;
      if (ownerCell) {
        if (normalizeLabel(ownerCell) === 'unassigned') {
          if (isAdmin) { ownerId = null; ownerName = 'Unassigned'; }
          else bad('Owner', 'Only an admin can leave a lead unassigned.');
        } else {
          const n = ownerCell.trim().toLowerCase();
          const byEmail = users.filter((u) => u.email.toLowerCase() === n);
          const matches = byEmail.length ? byEmail : users.filter((u) => foldName(u.name) === foldName(ownerCell));
          if (matches.length === 0) bad('Owner', `Owner "${ownerCell}" does not match any user. Use the user's email or full name.`);
          else if (matches.length > 1) bad('Owner', `Owner "${ownerCell}" matches more than one user. Use the email address.`);
          else if (!isAdmin && matches[0].id !== user.id) bad('Owner', 'Only an admin can assign a lead to another user.');
          else if (!matches[0].isActive) bad('Owner', `Owner "${ownerCell}" is an inactive user.`);
          else { ownerId = matches[0].id; ownerName = matches[0].name; }
        }
      }

      // Duplicate email inside the file
      if (dto.email) {
        const first = seenEmail.get(dto.email);
        if (first) bad('Email', `Duplicate email: ${dto.email} is already used in row ${first}.`);
        else seenEmail.set(dto.email, rec.row);
      }

      return {
        row: rec.row,
        errors,
        data: { dto, ownerId },
        values: {
          Name: dto.name ?? c.name, Email: dto.email ?? '', Phone: dto.phone ?? '',
          Company: linked?.name ?? dto.companyName ?? '',
          Source: SOURCE_LABEL[source ?? 'OTHER'], Status: STATUS_LABEL[status ?? 'NEW'], Priority: PRIORITY_LABEL[priority ?? 'MEDIUM'],
          Owner: ownerName, Notes: dto.notes ?? '',
        },
      };
    });
  }

  async update(id: string, dto: UpdateLeadDto, user: AuthUser) {
    const existing = await this.findAccessibleOrThrow(id, user);
    const [ownerId] = await Promise.all([this.resolveOwner(dto.ownerId, user, existing.ownerId), this.assertLinksExist(dto)]);

    // Did the status actually change? (PATCH with the same status is not a change.)
    const statusChangedTo = dto.status && dto.status !== existing.status ? dto.status : null;

    // Everything runs in ONE transaction so the automation can join it and
    // either both the status change and the follow-up task are saved, or neither.
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.lead.update({
        where: { id },
        data: {
          name: dto.name, email: dto.email, phone: dto.phone, companyName: dto.companyName,
          companyId: dto.companyId, contactId: dto.contactId, source: dto.source,
          status: dto.status, priority: dto.priority, notes: dto.notes, ownerId,
        },
        include: { owner: ownerSelect, company: companySelect },
      });

      if (statusChangedTo) {
        // Automation runs inside this transaction (QUALIFIED => one follow-up task per lead)
        await this.automation.onLeadStatusChanged(tx, {
          lead: updated, previousStatus: existing.status, newStatus: statusChangedTo, actorId: user.id,
        });
      }
      return updated;
    });
  }

  archive(id: string, user: AuthUser) {
    return this.setArchived(id, user, new Date());
  }

  restore(id: string, user: AuthUser) {
    return this.setArchived(id, user, null);
  }

  private async setArchived(id: string, user: AuthUser, archivedAt: Date | null) {
    await this.findAccessibleOrThrow(id, user);
    return this.prisma.lead.update({
      where: { id },
      data: { archivedAt },
      include: { owner: ownerSelect, company: companySelect },
    });
  }

  // ---------- business rules ----------

  /**
   * Decide who owns the lead after a create/update.
   *  - Rep: always themselves. Sending someone else's id is a 403.
   *  - Admin: the given user (must exist and be ACTIVE), or `current` if not provided.
   * `undefined` in the dto means "not sent", `null` means "unassign" (admin only).
   */
  async resolveOwner(
    requested: string | null | undefined,
    user: Pick<AuthUser, 'id' | 'role'>,
    current: string | null,
  ): Promise<string | null> {
    if (user.role !== Role.ADMIN) {
      if (requested !== undefined && requested !== user.id) {
        throw new ForbiddenException('Only an admin can assign a lead to another user');
      }
      // New leads belong to the rep; existing ones keep their owner (which is the rep)
      return current ?? user.id;
    }
    if (requested === undefined) return current;
    if (requested === null) return null;
    const owner = await this.prisma.user.findUnique({ where: { id: requested } });
    if (!owner) throw new BadRequestException('Owner not found');
    if (!owner.isActive) throw new BadRequestException('Cannot assign a lead to an inactive user');
    return owner.id;
  }

  /** companyId / contactId must point at real rows, otherwise a clear 400 (not a DB error). */
  private async assertLinksExist(dto: { companyId?: string | null; contactId?: string | null }) {
    const [company, contact] = await Promise.all([
      dto.companyId ? this.prisma.company.findUnique({ where: { id: dto.companyId } }) : true,
      dto.contactId ? this.prisma.contact.findUnique({ where: { id: dto.contactId } }) : true,
    ]);
    if (!company) throw new BadRequestException('Company not found');
    if (!contact) throw new BadRequestException('Contact not found');
  }
}
