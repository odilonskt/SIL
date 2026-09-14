import { Module } from '@nestjs/common';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { ApiKeysController } from './api-keys.controller';
import { ApiKeysService } from './api-keys.service';
import { ApiKeyThrottlerGuard } from './guards/api-key-throttler.guard';
import { ApiKeyGuard } from './guards/api-key.guard';
import { ApiKeyAuditInterceptor } from './interceptors/api-key-audit.interceptor';

@Module({
  imports: [PrismaModule],
  controllers: [ApiKeysController],
  providers: [
    ApiKeysService,
    ApiKeyGuard,
    ApiKeyThrottlerGuard,
    ApiKeyAuditInterceptor,
  ],
  exports: [ApiKeyGuard, ApiKeyThrottlerGuard, ApiKeyAuditInterceptor],
})
export class ApiKeysModule {}
