import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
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
    const [rows, total] = await Promise.all([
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

  /**
   * Name and role. Role guards: an admin cannot change their own role (so nobody locks themselves
   * out of administration by accident), and the last active admin can never be demoted.
   * Records (leads, deals, tasks) stay with the user whatever the role change.
   */
  async update(id: string, dto: UpdateUserDto, actingUserId: string) {
    const target = await this.prisma.user.findUnique({ where: { id }, select: { id: true, role: true, isActive: true } });
    if (!target) throw new NotFoundException('User not found');
    if (dto.role && dto.role !== target.role) {
      if (id === actingUserId) throw new BadRequestException('You cannot change your own role');
      if (target.role === Role.ADMIN && target.isActive) {
        const otherAdmins = await this.prisma.user.count({ where: { role: Role.ADMIN, isActive: true, id: { not: id } } });
        if (otherAdmins === 0) throw new ConflictException('At least one active admin is required');
      }
    }
    return this.prisma.user.update({ where: { id }, data: dto, select: publicUserSelect });
  }

  /**
   * Admin sets a new password for someone else (for a forgotten one). Their existing sessions end:
   * passwordChangedAt makes every token issued before now invalid. Your own password goes through
   * POST /auth/change-password, which asks for the current one and keeps your session.
   */
  async resetPassword(id: string, password: string, actingUserId: string) {
    if (id === actingUserId) throw new BadRequestException('Use Change password for your own account');
    const target = await this.prisma.user.findUnique({ where: { id }, select: { id: true } });
    if (!target) throw new NotFoundException('User not found');
    return this.prisma.user.update({
      where: { id },
      data: { passwordHash: await bcrypt.hash(password, 10), passwordChangedAt: new Date() },
      select: publicUserSelect,
    });
  }

  async setStatus(id: string, isActive: boolean, actingUserId: string) {
    if (id === actingUserId && !isActive) throw new BadRequestException('You cannot deactivate your own account');
    return this.prisma.user.update({ where: { id }, data: { isActive }, select: publicUserSelect });
  }
}
