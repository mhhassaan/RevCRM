import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { pageArgs, paginated } from '../common/dto/pagination.dto';
import { DealsService } from '../deals/deals.service';
import { LeadsService } from '../leads/leads.service';
import { CreateActivityDto } from './dto/create-activity.dto';
import { ListActivitiesDto } from './dto/list-activities.dto';

const include = { author: { select: { id: true, name: true } } } as const;

@Injectable()
export class ActivitiesService {
  constructor(private prisma: PrismaService, private leads: LeadsService, private deals: DealsService) {}

  /**
   * Activities are visible when their parent is. We check the parent with the same
   * 404-for-others rule used by leads/deals, so access logic lives in one place.
   */
  private async assertParentAccessible(leadId: string | undefined, dealId: string | undefined, user: AuthUser) {
    if (!!leadId === !!dealId) {
      throw new BadRequestException('Provide exactly one of leadId or dealId');
    }
    if (leadId) await this.leads.findAccessibleOrThrow(leadId, user);
    else await this.deals.findAccessibleOrThrow(dealId!, user);
  }

  async create(dto: CreateActivityDto, user: AuthUser) {
    await this.assertParentAccessible(dto.leadId, dto.dealId, user);
    return this.prisma.activity.create({
      data: { type: dto.type, body: dto.body, leadId: dto.leadId, dealId: dto.dealId, authorId: user.id },
      include,
    });
  }

  async list(q: ListActivitiesDto, user: AuthUser) {
    await this.assertParentAccessible(q.leadId, q.dealId, user);
    const where = q.leadId ? { leadId: q.leadId } : { dealId: q.dealId };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.activity.findMany({ where, include, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], ...pageArgs(q) }),
      this.prisma.activity.count({ where }),
    ]);
    return paginated(rows, total, q.page, q.pageSize);
  }
}
