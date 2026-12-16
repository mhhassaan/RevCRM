import { Module } from '@nestjs/common';
import { AutomationModule } from '../automation/automation.module';
import { LeadsModule } from '../leads/leads.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { DealsController } from './deals.controller';
import { DealsService } from './deals.service';

@Module({
  imports: [LeadsModule, NotificationsModule, AutomationModule], // LeadsService.findAccessibleOrThrow; automation rules on stage changes
  controllers: [DealsController],
  providers: [DealsService],
  exports: [DealsService], // tasks + activities check deal access too
})
export class DealsModule {}
