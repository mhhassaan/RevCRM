import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { LeadsModule } from './leads/leads.module';
import { CompaniesModule } from './companies/companies.module';
import { ContactsModule } from './contacts/contacts.module';
import { DealsModule } from './deals/deals.module';
import { TasksModule } from './tasks/tasks.module';
import { ActivitiesModule } from './activities/activities.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { AutomationModule } from './automation/automation.module';
import { NotificationsModule } from './notifications/notifications.module';
import { AiModule } from './ai/ai.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { envInt, throttleMessage } from './common/throttle.config';

@Module({
  imports: [
    // Tests (NODE_ENV=test, set by Jest) read .env.test, everything else reads .env
    ConfigModule.forRoot({ isGlobal: true, envFilePath: process.env.NODE_ENV === 'test' ? '.env.test' : '.env' }),
    // Rate limiting: default limit for every route, stricter ones on login and AI (throttle.config.ts)
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [
          {
            limit: Number(config.get('THROTTLE_LIMIT')) || 120,
            ttl: Number(config.get('THROTTLE_TTL_MS')) || 60_000,
          },
        ],
        errorMessage: (context) => throttleMessage(context),
      }),
    }),
    PrismaModule,
    AuthModule,
    UsersModule,
    LeadsModule,
    CompaniesModule,
    ContactsModule,
    DealsModule,
    TasksModule,
    ActivitiesModule,
    DashboardModule,
    AutomationModule,
    NotificationsModule,
    AiModule,
  ],
  providers: [
    // Throttle first so brute-force attempts are counted even when the request would be rejected as 401
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    // Order matters: authenticate first, then check roles
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
