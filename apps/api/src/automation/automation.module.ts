import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { AutomationController } from './automation.controller';
import { AutomationRulesService } from './automation-rules.service';
import { AutomationService } from './automation.service';

@Module({
  imports: [NotificationsModule],
  controllers: [AutomationController],
  providers: [AutomationService, AutomationRulesService],
  exports: [AutomationService],
})
export class AutomationModule {}
