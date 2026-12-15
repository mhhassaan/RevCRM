import { Module } from '@nestjs/common';
import { DealsModule } from '../deals/deals.module';
import { LeadsModule } from '../leads/leads.module';
import { ActivitiesController } from './activities.controller';
import { ActivitiesService } from './activities.service';

@Module({ imports: [LeadsModule, DealsModule], controllers: [ActivitiesController], providers: [ActivitiesService] })
export class ActivitiesModule {}
