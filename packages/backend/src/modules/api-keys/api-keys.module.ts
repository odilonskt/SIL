import { Module } from '@nestjs/common';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { ApiKeysController } from './api-keys.controller';
import { ApiKeysService } from './api-keys.service';
import { ApiKeyThrottlerGuard } from './guards/api-key-throttler.guard';
import { ApiKeyGuard } from './guards/api-key.guard';
import { ApiKeyAuditInterceptor } from './interceptors/api-key-audit.interceptor';
import { ApiKeyUsageLogService } from './services/api-key-usage-log.service';

@Module({
  imports: [PrismaModule, PlanAccessModule],
  controllers: [ApiKeysController],
  providers: [
    ApiKeysService,
    ApiKeyUsageLogService,
    ApiKeyGuard,
    ApiKeyThrottlerGuard,
    ApiKeyAuditInterceptor,
  ],
  exports: [ApiKeyUsageLogService, ApiKeyGuard, ApiKeyThrottlerGuard, ApiKeyAuditInterceptor],
})
export class ApiKeysModule {}
