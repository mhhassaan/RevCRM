import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { pageArgs, paginated } from '../common/dto/pagination.dto';
import { assertCanModify, ownerScope } from '../common/utils/ownership';
import { withNumericValue } from '../common/utils/decimal';
import { CreateContactDto, UpdateContactDto } from './dto/create-contact.dto';
import { ListContactsDto } from './dto/list-contacts.dto';

@Injectable()
export class ContactsService {
  constructor(private prisma: PrismaService) {}

  async list(q: ListContactsDto) {
    const s = q.search?.trim();
    const where: Prisma.ContactWhereInput = {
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
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.contact.findMany({
        where,
        include: { company: { select: { id: true, name: true } } },
        orderBy: [{ [q.sortBy]: q.sortOrder }, { id: 'asc' }],
        ...pageArgs(q),
      }),
      this.prisma.contact.count({ where }),
    ]);
    return paginated(rows, total, q.page, q.pageSize);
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
