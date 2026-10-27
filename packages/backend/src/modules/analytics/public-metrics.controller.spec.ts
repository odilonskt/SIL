import { Test, TestingModule } from '@nestjs/testing';
import { ApiKeyThrottlerGuard } from '../api-keys/guards/api-key-throttler.guard';
import { ApiKeyGuard, ApiKeyRequest } from '../api-keys/guards/api-key.guard';
import { ApiKeyAuditInterceptor } from '../api-keys/interceptors/api-key-audit.interceptor';
import { AnalyticsService } from './analytics.service';
import { PublicMetricsController } from './public-metrics.controller';

describe('PublicMetricsController', () => {
  let controller: PublicMetricsController;
  let service: {
    getUserStats: jest.Mock;
    getUserTopProducts: jest.Mock;
    getUserClicksByMarketplace: jest.Mock;
  };
  const req = {
    apiKeyUserId: 'owner-1',
    query: { userId: 'attacker' },
    body: { userId: 'attacker' },
  } as unknown as ApiKeyRequest;

  beforeEach(async () => {
    service = {
      getUserStats: jest.fn().mockResolvedValue({}),
      getUserTopProducts: jest.fn().mockResolvedValue([]),
      getUserClicksByMarketplace: jest.fn().mockResolvedValue([]),
    };
    const allow = { canActivate: () => true };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [PublicMetricsController],
      providers: [{ provide: AnalyticsService, useValue: service }],
    })
      .overrideGuard(ApiKeyGuard)
      .useValue(allow)
      .overrideGuard(ApiKeyThrottlerGuard)
      .useValue(allow)
      .overrideInterceptor(ApiKeyAuditInterceptor)
      .useValue({ intercept: (_c: unknown, next: { handle: () => unknown }) => next.handle() })
      .compile();

    controller = module.get(PublicMetricsController);
  });

  it('usa sempre apiKeyUserId, ignorando userId de query/body', async () => {
    await controller.stats(req);
    await controller.topProducts(req);
    await controller.clicksByMarketplace(req);

    expect(service.getUserStats).toHaveBeenCalledWith('owner-1');
    expect(service.getUserTopProducts).toHaveBeenCalledWith('owner-1');
    expect(service.getUserClicksByMarketplace).toHaveBeenCalledWith('owner-1');
  });

  it('falha se apiKeyUserId estiver ausente', () => {
    expect(() => controller.stats({} as ApiKeyRequest)).toThrow();
    expect(service.getUserStats).not.toHaveBeenCalled();
  });
});
