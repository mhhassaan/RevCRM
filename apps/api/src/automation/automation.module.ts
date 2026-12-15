import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { AutomationService } from './automation.service';

@Module({ imports: [NotificationsModule], providers: [AutomationService], exports: [AutomationService] })
export class AutomationModule {}
