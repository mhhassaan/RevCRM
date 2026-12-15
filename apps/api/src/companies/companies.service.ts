import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { pageArgs, paginated } from '../common/dto/pagination.dto';
import { assertCanModify, ownerScope } from '../common/utils/ownership';
import { withNumericValue } from '../common/utils/decimal';
import { CreateCompanyDto, UpdateCompanyDto } from './dto/create-company.dto';
import { ListCompaniesDto } from './dto/list-companies.dto';

@Injectable()
export class CompaniesService {
  constructor(private prisma: PrismaService) {}

  /** Shared directory: every signed-in user can list all companies. */
  async list(q: ListCompaniesDto) {
    const where: Prisma.CompanyWhereInput = {
      ...(q.includeArchived ? {} : { archivedAt: null }),
      ...(q.search?.trim() && { name: { contains: q.search.trim(), mode: 'insensitive' } }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.company.findMany({
        where,
        orderBy: [{ [q.sortBy]: q.sortOrder }, { id: 'asc' }],
        include: { _count: { select: { contacts: true, leads: true } } },
        ...pageArgs(q),
      }),
      this.prisma.company.count({ where }),
    ]);
    return paginated(rows, total, q.page, q.pageSize);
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
