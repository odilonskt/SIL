import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../../../generated/prisma/client';
import { buildPoolSettings } from './pool-config';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor(configService: ConfigService) {
    const isProduction = configService.get('NODE_ENV') === 'production';

    super({
      adapter: new PrismaPg({
        connectionString: configService.get<string>('DATABASE_URL'),
        ...buildPoolSettings(configService),
      }),
      log: isProduction ? ['warn', 'error'] : ['query', 'info', 'warn', 'error'],
    });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
