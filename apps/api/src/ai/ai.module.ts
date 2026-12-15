import { Module } from '@nestjs/common';
import { LeadsModule } from '../leads/leads.module';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { AI_PROVIDER } from './ai.provider';
import { DeepSeekProvider } from './deepseek.provider';

@Module({
  imports: [LeadsModule],
  controllers: [AiController],
  providers: [AiService, { provide: AI_PROVIDER, useClass: DeepSeekProvider }],
})
export class AiModule {}
