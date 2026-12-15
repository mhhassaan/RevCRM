import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { pageArgs, paginated } from '../common/dto/pagination.dto';
import { CreateUserDto } from './dto/create-user.dto';
import { ListUsersDto } from './dto/list-users.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { publicUserSelect } from './user.select';

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  async list(q: ListUsersDto) {
    const where: Prisma.UserWhereInput = {
      ...(q.role && { role: q.role }),
      ...(q.isActive !== undefined && { isActive: q.isActive }),
      ...(q.search && {
        OR: [
          { name: { contains: q.search, mode: 'insensitive' } },
          { email: { contains: q.search, mode: 'insensitive' } },
        ],
      }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where, select: publicUserSelect, orderBy: { [q.sortBy]: q.sortOrder }, ...pageArgs(q),
      }),
      this.prisma.user.count({ where }),
    ]);
    return paginated(rows, total, q.page, q.pageSize);
  }

  /** Lightweight list for owner/assignee dropdowns — open to every signed-in user. */
  options() {
    return this.prisma.user.findMany({
      where: { isActive: true },
      select: { id: true, name: true, role: true },
      orderBy: { name: 'asc' },
    });
  }

  async create(dto: CreateUserDto) {
    // Check first for a friendly 409; the unique index (P2002 -> 409) still covers races
    const exists = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (exists) throw new ConflictException('A user with this email already exists');
    return this.prisma.user.create({
      data: {
        email: dto.email, name: dto.name, role: Role.SALES_REP,
        passwordHash: await bcrypt.hash(dto.password, 10),
      },
      select: publicUserSelect,
    });
  }

  update(id: string, dto: UpdateUserDto) {
    return this.prisma.user.update({ where: { id }, data: dto, select: publicUserSelect }); // P2025 -> 404
  }

  async setStatus(id: string, isActive: boolean, actingUserId: string) {
    if (id === actingUserId && !isActive) throw new BadRequestException('You cannot deactivate your own account');
    return this.prisma.user.update({ where: { id }, data: { isActive }, select: publicUserSelect });
  }
}
