import { BullModule, InjectQueue } from '@nestjs/bullmq';
import { Module, OnModuleInit } from '@nestjs/common';
import { Queue } from 'bullmq';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { DataRetentionProcessor } from './data-retention.processor';
import { DataRetentionService } from './data-retention.service';

// A conexão BullMQ (BullModule.forRootAsync) é global e vem do CampaignsModule.
@Module({
  imports: [PrismaModule, BullModule.registerQueue({ name: 'data-retention' })],
  providers: [DataRetentionService, DataRetentionProcessor],
})
export class DataRetentionModule implements OnModuleInit {
  constructor(@InjectQueue('data-retention') private readonly queue: Queue) {}

  // Idempotente por id: reiniciar o app só atualiza o agendador existente.
  async onModuleInit() {
    await this.queue.upsertJobScheduler(
      'data-retention-daily',
      { every: 24 * 60 * 60_000 },
      {
        name: 'run',
        opts: { attempts: 3, removeOnComplete: { count: 7 }, removeOnFail: { count: 7 } },
      },
    );
  }
}
