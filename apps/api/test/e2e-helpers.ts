import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { configureApp } from '../src/setup';

export const PASSWORD = 'Password123!';
export const DAY = 86_400_000;
export const inDays = (d: number) => new Date(Date.now() + d * DAY).toISOString();

export type Who = { id: string; cookie: string; email: string };

/** Shared plumbing for the newer e2e specs: one booted app, users with cookies, request helpers, a full wipe. */
export class E2e {
  app!: INestApplication;
  prisma!: PrismaService;

  http = () => request(this.app.getHttpServer());

  async boot() {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    this.app = moduleRef.createNestApplication();
    configureApp(this.app);
    await this.app.init();
    this.prisma = this.app.get(PrismaService);
  }

  async close() {
    await this.wipe();
    await this.app.close();
  }

  async makeUser(email: string, role: Role = Role.SALES_REP, extra: { name?: string; isActive?: boolean } = {}): Promise<Who> {
    const u = await this.prisma.user.create({
      data: { email, name: extra.name ?? email.split('@')[0], role, isActive: extra.isActive ?? true, passwordHash: bcrypt.hashSync(PASSWORD, 4) },
    });
    return { id: u.id, email, cookie: await this.login(email) };
  }

  async login(email: string, password = PASSWORD): Promise<string> {
    const res = await this.http().post('/api/auth/login').send({ email, password });
    return (res.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
  }

  async wipe() {
    const p = this.prisma;
    await p.notification.deleteMany();
    await p.automationRun.deleteMany();
    await p.activity.deleteMany();
    await p.task.deleteMany();
    await p.dealStageHistory.deleteMany();
    await p.deal.deleteMany();
    await p.leadStatusHistory.deleteMany();
    await p.lead.deleteMany();
    await p.contact.deleteMany();
    await p.company.deleteMany();
    await p.user.deleteMany();
  }

  get = (path: string, who: Who) => this.http().get(path).set('Cookie', who.cookie);
  post = (path: string, who: Who, body: object = {}) => this.http().post(path).set('Cookie', who.cookie).send(body);
  patch = (path: string, who: Who, body: object = {}) => this.http().patch(path).set('Cookie', who.cookie).send(body);
}
