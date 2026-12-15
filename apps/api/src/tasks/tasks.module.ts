import { Module } from '@nestjs/common';
import { DealsModule } from '../deals/deals.module';
import { LeadsModule } from '../leads/leads.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { TasksController } from './tasks.controller';
import { TasksService } from './tasks.service';

@Module({ imports: [LeadsModule, DealsModule, NotificationsModule], controllers: [TasksController], providers: [TasksService] })
export class TasksModule {}
