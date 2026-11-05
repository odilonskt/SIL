import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';

/**
 * Conexão Redis do BullMQ compartilhada por todas as filas da aplicação
 * (`campaign-runs`, `sales-post-dispatch`, `email-outbound`, ...). Extraída de
 * `campaigns.module.ts` (onde vivia antes) para não depender implicitamente de qual módulo
 * de feature a declara primeiro — qualquer módulo que registre uma fila importa este módulo.
 *
 * Conteúdo idêntico ao `BullModule.forRootAsync` que havia em `campaigns.module.ts`: mesmo
 * `useFactory`, mesma leitura de `REDIS_URL`, mesmo `maxRetriesPerRequest: null`. NestJS
 * deduplica módulos dinâmicos com a mesma assinatura, então importar `QueueModule` em vários
 * módulos de feature não duplica a conexão nem depende da ordem de import em `app.module.ts`.
 */
@Module({
  imports: [
    BullModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        connection: {
          url: configService.get<string>('REDIS_URL') || 'redis://localhost:6379',
          // Exigido pelo BullMQ para workers.
          maxRetriesPerRequest: null,
        },
      }),
    }),
  ],
  exports: [BullModule],
})
export class QueueModule {}
