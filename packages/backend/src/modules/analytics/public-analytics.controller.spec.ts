import { Test, TestingModule } from '@nestjs/testing';
import { ApiKeyThrottlerGuard } from '../api-keys/guards/api-key-throttler.guard';
import { ApiKeyGuard, ApiKeyRequest } from '../api-keys/guards/api-key.guard';
import { ApiKeyAuditInterceptor } from '../api-keys/interceptors/api-key-audit.interceptor';
import { PrismaService } from '../shared/prisma/prisma.service';
import { AnalyticsService } from './analytics.service';
import { PublicAnalyticsController } from './public-analytics.controller';

const passThroughInterceptor = {
  intercept: (_: unknown, next: { handle: () => unknown }) => next.handle(),
};

async function buildController(
  providers: Parameters<typeof Test.createTestingModule>[0]['providers'],
): Promise<PublicAnalyticsController> {
  // Auth/limite/auditoria reais são cobertos em api-keys/public-api.http.spec.ts.
  const module: TestingModule = await Test.createTestingModule({
    controllers: [PublicAnalyticsController],
    providers,
  })
    .overrideGuard(ApiKeyGuard)
    .useValue({ canActivate: () => true })
    .overrideGuard(ApiKeyThrottlerGuard)
    .useValue({ canActivate: () => true })
    .overrideInterceptor(ApiKeyAuditInterceptor)
    .useValue(passThroughInterceptor)
    .compile();

  return module.get(PublicAnalyticsController);
}

// Simula o que o ApiKeyGuard deixa na request, com um userId espúrio na query.
const request = {
  apiKeyUserId: 'owner-1',
  query: { userId: 'victim-2' },
} as unknown as ApiKeyRequest;

describe('PublicAnalyticsController', () => {
  describe('delegação com o userId da chave', () => {
    let controller: PublicAnalyticsController;
    let service: {
      getUserStats: jest.Mock;
      getUserClicksByMarketplace: jest.Mock;
      getUserClicksByCategory: jest.Mock;
      getUserTopProducts: jest.Mock;
      getAffiliateLinkAnalytics: jest.Mock;
    };

    beforeEach(async () => {
      service = {
        getUserStats: jest.fn().mockResolvedValue({}),
        getUserClicksByMarketplace: jest.fn().mockResolvedValue([]),
        getUserClicksByCategory: jest.fn().mockResolvedValue([]),
        getUserTopProducts: jest.fn().mockResolvedValue([]),
        getAffiliateLinkAnalytics: jest.fn().mockResolvedValue({}),
      };
      controller = await buildController([{ provide: AnalyticsService, useValue: service }]);
    });

    it('stats -> getUserStats(owner)', async () => {
      await controller.getStats(request);
      expect(service.getUserStats).toHaveBeenCalledWith('owner-1');
    });

    it('clicks-by-marketplace -> getUserClicksByMarketplace(owner)', async () => {
      await controller.getClicksByMarketplace(request);
      expect(service.getUserClicksByMarketplace).toHaveBeenCalledWith('owner-1');
    });

    it('clicks-by-category -> getUserClicksByCategory(owner)', async () => {
      await controller.getClicksByCategory(request);
      expect(service.getUserClicksByCategory).toHaveBeenCalledWith('owner-1');
    });

    it('top-products -> getUserTopProducts(owner) com o limite padrão do service', async () => {
      await controller.getTopProducts(request);
      expect(service.getUserTopProducts).toHaveBeenCalledWith('owner-1');
    });

    it('top-products devolve productId, clickCount e name', async () => {
      const rows = [{ productId: 'p1', name: 'Produto 1', clickCount: 3 }];
      service.getUserTopProducts.mockResolvedValueOnce(rows);
      await expect(controller.getTopProducts(request)).resolves.toEqual(rows);
    });

    it('affiliate-links -> getAffiliateLinkAnalytics(owner)', async () => {
      await controller.getAffiliateLinks(request);
      expect(service.getAffiliateLinkAnalytics).toHaveBeenCalledWith('owner-1');
    });
  });

  // AnalyticsService real com Prisma simulando um dono sem nenhum link: prova o
  // que os métodos existentes de fato devolvem nesse caso (sem erro).
  describe('dono sem links (AnalyticsService real)', () => {
    let controller: PublicAnalyticsController;

    beforeEach(async () => {
      const prisma = {
        affiliateLink: {
          count: jest.fn().mockResolvedValue(0),
          findMany: jest.fn().mockResolvedValue([]),
        },
        affiliateLinkClick: {
          count: jest.fn().mockResolvedValue(0),
          groupBy: jest.fn().mockResolvedValue([]),
        },
        campaign: { count: jest.fn().mockResolvedValue(0) },
      };
      controller = await buildController([
        AnalyticsService,
        { provide: PrismaService, useValue: prisma },
      ]);
    });

    it('stats devolve totais zerados', async () => {
      await expect(controller.getStats(request)).resolves.toEqual({
        totalLinks: 0,
        totalClicks: 0,
        totalCampaigns: 0,
        activeCampaigns: 0,
      });
    });

    it('clicks-by-marketplace devolve lista vazia', async () => {
      await expect(controller.getClicksByMarketplace(request)).resolves.toEqual([]);
    });

    it('top-products devolve lista vazia', async () => {
      await expect(controller.getTopProducts(request)).resolves.toEqual([]);
    });

    it('affiliate-links devolve totais zerados e lista vazia', async () => {
      await expect(controller.getAffiliateLinks(request)).resolves.toEqual({
        totalLinks: 0,
        totalClicks: 0,
        links: [],
      });
    });
  });
});
