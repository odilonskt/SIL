import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AnalyticsService } from './analytics.service';
import { PrismaService } from '../shared/prisma/prisma.service';

interface PrismaMock {
  campaign: { findFirst: jest.Mock; findMany: jest.Mock; count: jest.Mock };
  salesPost: { findMany: jest.Mock; groupBy: jest.Mock };
  affiliateLinkClick: { count: jest.Mock; groupBy: jest.Mock };
  affiliateLink: { findMany: jest.Mock; count: jest.Mock };
}

describe('AnalyticsService', () => {
  let service: AnalyticsService;
  let prisma: PrismaMock;

  beforeEach(async () => {
    prisma = {
      campaign: { findFirst: jest.fn(), findMany: jest.fn(), count: jest.fn() },
      salesPost: { findMany: jest.fn(), groupBy: jest.fn() },
      affiliateLinkClick: { count: jest.fn(), groupBy: jest.fn() },
      affiliateLink: { findMany: jest.fn(), count: jest.fn() },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [AnalyticsService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<AnalyticsService>(AnalyticsService);
  });

  describe('filtro days', () => {
    const since = { createdAt: { gte: expect.any(Date) } };

    it('stats sem days mantém o histórico completo', async () => {
      await service.getUserStats('user-1');
      expect(prisma.affiliateLink.count).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
      expect(prisma.affiliateLinkClick.count).toHaveBeenCalledWith({
        where: { affiliateLink: { userId: 'user-1' }, isBot: false },
      });
    });

    it('stats com days janela links, cliques e campanhas, mas não as ativas', async () => {
      await service.getUserStats('user-1', 7);
      expect(prisma.affiliateLink.count).toHaveBeenCalledWith({
        where: { userId: 'user-1', ...since },
      });
      expect(prisma.affiliateLinkClick.count).toHaveBeenCalledWith({
        where: { affiliateLink: { userId: 'user-1' }, isBot: false, ...since },
      });
      expect(prisma.campaign.count).toHaveBeenCalledWith({ where: { userId: 'user-1', ...since } });
      expect(prisma.campaign.count).toHaveBeenCalledWith({
        where: { userId: 'user-1', status: 'ACTIVE' },
      });
    });

    it('clicks-by-marketplace e top-products janelam os cliques com days', async () => {
      prisma.affiliateLinkClick.groupBy.mockResolvedValue([]);
      prisma.affiliateLink.findMany.mockResolvedValue([]);
      await service.getUserClicksByMarketplace('user-1', 30);
      await service.getUserTopProducts('user-1', 10, 90);
      for (const call of prisma.affiliateLinkClick.groupBy.mock.calls) {
        expect(call[0].where).toEqual({
          affiliateLink: { userId: 'user-1' },
          isBot: false,
          ...since,
        });
      }
      expect(prisma.affiliateLinkClick.groupBy).toHaveBeenCalledTimes(2);
    });
  });

  describe('getUserClicksByMarketplace', () => {
    it('soma os cliques de links do mesmo marketplace numa única entrada, ordenado desc', async () => {
      prisma.affiliateLinkClick.groupBy.mockResolvedValue([
        { affiliateLinkId: 'link-ml-1', _count: { id: 5 } },
        { affiliateLinkId: 'link-amz', _count: { id: 4 } },
        { affiliateLinkId: 'link-ml-2', _count: { id: 3 } },
      ]);
      prisma.affiliateLink.findMany.mockResolvedValue([
        { id: 'link-ml-1', marketplace: 'MERCADO_LIVRE' },
        { id: 'link-ml-2', marketplace: 'MERCADO_LIVRE' },
        { id: 'link-amz', marketplace: 'AMAZON' },
      ]);

      await expect(service.getUserClicksByMarketplace('user-1')).resolves.toEqual([
        { marketplace: 'MERCADO_LIVRE', clickCount: 8 },
        { marketplace: 'AMAZON', clickCount: 4 },
      ]);
    });

    it('escopa as duas consultas pelo dono', async () => {
      prisma.affiliateLinkClick.groupBy.mockResolvedValue([
        { affiliateLinkId: 'link-1', _count: { id: 1 } },
      ]);
      prisma.affiliateLink.findMany.mockResolvedValue([{ id: 'link-1', marketplace: 'AMAZON' }]);

      await service.getUserClicksByMarketplace('user-1');

      expect(prisma.affiliateLinkClick.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { affiliateLink: { userId: 'user-1' }, isBot: false },
        }),
      );
      expect(prisma.affiliateLink.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: { in: ['link-1'] }, userId: 'user-1' } }),
      );
    });

    it('dono sem links devolve lista vazia', async () => {
      prisma.affiliateLinkClick.groupBy.mockResolvedValue([]);
      prisma.affiliateLink.findMany.mockResolvedValue([]);

      await expect(service.getUserClicksByMarketplace('user-1')).resolves.toEqual([]);
    });
  });

  describe('getUserClicksByCategory', () => {
    const cat = (id: string, name: string) => ({ product: { category: { id, name } } });

    it('soma os cliques por categoria, ordenado desc, e ignora link sem produto', async () => {
      prisma.affiliateLinkClick.groupBy.mockResolvedValue([
        { affiliateLinkId: 'l1', _count: { id: 2 } },
        { affiliateLinkId: 'l2', _count: { id: 6 } },
        { affiliateLinkId: 'l3', _count: { id: 3 } },
        { affiliateLinkId: 'l4', _count: { id: 9 } },
      ]);
      prisma.affiliateLink.findMany.mockResolvedValue([
        { id: 'l1', ...cat('c-moda', 'Moda') },
        { id: 'l2', ...cat('c-casa', 'Casa') },
        { id: 'l3', ...cat('c-moda', 'Moda') },
        { id: 'l4', product: null },
      ]);

      await expect(service.getUserClicksByCategory('user-1')).resolves.toEqual([
        { categoryId: 'c-casa', category: 'Casa', clickCount: 6 },
        { categoryId: 'c-moda', category: 'Moda', clickCount: 5 },
      ]);
    });

    it('desempata por nome da categoria', async () => {
      prisma.affiliateLinkClick.groupBy.mockResolvedValue([
        { affiliateLinkId: 'l1', _count: { id: 4 } },
        { affiliateLinkId: 'l2', _count: { id: 4 } },
      ]);
      prisma.affiliateLink.findMany.mockResolvedValue([
        { id: 'l1', ...cat('c-z', 'Zebra') },
        { id: 'l2', ...cat('c-a', 'Alfa') },
      ]);

      const result = await service.getUserClicksByCategory('user-1');

      expect(result.map((r) => r.category)).toEqual(['Alfa', 'Zebra']);
    });

    it('escopa as consultas pelo dono e exclui bots', async () => {
      prisma.affiliateLinkClick.groupBy.mockResolvedValue([
        { affiliateLinkId: 'l1', _count: { id: 1 } },
      ]);
      prisma.affiliateLink.findMany.mockResolvedValue([{ id: 'l1', ...cat('c1', 'Moda') }]);

      await service.getUserClicksByCategory('user-1');

      expect(prisma.affiliateLinkClick.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { affiliateLink: { userId: 'user-1' }, isBot: false },
        }),
      );
      expect(prisma.affiliateLink.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: { in: ['l1'] }, userId: 'user-1' } }),
      );
    });

    it('sem cliques devolve lista vazia sem consultar links', async () => {
      prisma.affiliateLinkClick.groupBy.mockResolvedValue([]);

      await expect(service.getUserClicksByCategory('user-1')).resolves.toEqual([]);
      expect(prisma.affiliateLink.findMany).not.toHaveBeenCalled();
    });
  });

  describe('getCampaignAnalytics', () => {
    it('lança NotFoundException pra uma campanha de outro usuário (não vaza 403 vs. 404)', async () => {
      // findFirst já filtra por { id, userId } — simula "não encontrada
      // pra este usuário" independente de existir pra outro.
      prisma.campaign.findFirst.mockResolvedValue(null);

      await expect(service.getCampaignAnalytics('user-1', 'other-users-campaign')).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.campaign.findFirst).toHaveBeenCalledWith({
        where: { id: 'other-users-campaign', userId: 'user-1' },
        select: { id: true, name: true },
      });
    });

    // Publications/failedPublications por agregação no banco (groupBy por
    // status), nunca por findMany + .filter(...).length em array completo.
    it('calcula publicações, falhas e CTR corretamente por agregação (groupBy por status)', async () => {
      prisma.campaign.findFirst.mockResolvedValue({ id: 'camp-1', name: 'Campanha' });
      prisma.salesPost.groupBy.mockImplementation(({ by }: { by: string[] }) => {
        if (by.includes('status')) {
          return Promise.resolve([
            { status: 'SENT', _count: { _all: 2 } },
            { status: 'FAILED', _count: { _all: 1 } },
          ]);
        }
        return Promise.resolve([{ affiliateLinkId: 'link-1' }, { affiliateLinkId: null }]);
      });
      prisma.affiliateLinkClick.count.mockResolvedValue(4);

      const result = await service.getCampaignAnalytics('user-1', 'camp-1');

      expect(result.publications).toBe(2);
      expect(result.failedPublications).toBe(1);
      expect(result.clicks).toBe(4);
      expect(result.ctr).toBe(2);
      expect(prisma.salesPost.findMany).not.toHaveBeenCalled();
    });

    // Critério (#106): "user-agent de robô conhecido ... fica fora das
    // contagens do usuário".
    it('dado que há cliques marcados como robô, quando calcula a contagem, então exclui isBot=true', async () => {
      prisma.campaign.findFirst.mockResolvedValue({ id: 'camp-1', name: 'Campanha' });
      prisma.salesPost.groupBy.mockImplementation(({ by }: { by: string[] }) => {
        if (by.includes('status')) {
          return Promise.resolve([{ status: 'SENT', _count: { _all: 1 } }]);
        }
        return Promise.resolve([{ affiliateLinkId: 'link-1' }]);
      });
      prisma.affiliateLinkClick.count.mockResolvedValue(0);

      await service.getCampaignAnalytics('user-1', 'camp-1');

      expect(prisma.affiliateLinkClick.count).toHaveBeenCalledWith({
        where: { affiliateLinkId: { in: ['link-1'] }, isBot: false },
      });
    });

    it('nunca fabrica conversões/receita estimada sem uma fonte real', async () => {
      prisma.campaign.findFirst.mockResolvedValue({ id: 'camp-1', name: 'Campanha' });
      prisma.salesPost.groupBy.mockResolvedValue([]);

      const result = await service.getCampaignAnalytics('user-1', 'camp-1');

      expect(result.conversions).toBeNull();
      expect(result.estimatedRevenue).toBeNull();
      expect(result.ctr).toBeNull();
    });
  });

  describe('getCampaignsOverview', () => {
    it('retorna lista vazia sem consultar posts quando o usuário não tem campanhas', async () => {
      prisma.campaign.findMany.mockResolvedValue([]);

      const result = await service.getCampaignsOverview('user-1');

      expect(result).toEqual({ campaigns: [] });
      expect(prisma.salesPost.findMany).not.toHaveBeenCalled();
    });

    // runOnce (campaigns.service.ts) reaproveita o MESMO affiliateLinkId para
    // todo post do mesmo produto numa campanha — N posts no mesmo link não
    // podem multiplicar os cliques daquele link por N (issue #61).
    it('dado 3 SalesPost no mesmo affiliateLinkId e 10 cliques, os cliques são contados uma vez por link distinto (nunca 30)', async () => {
      prisma.campaign.findMany.mockResolvedValue([
        { id: 'camp-1', name: 'Campanha', status: 'ACTIVE' },
      ]);
      prisma.salesPost.findMany.mockResolvedValue([
        { campaignId: 'camp-1', status: 'SENT', affiliateLinkId: 'link-1' },
        { campaignId: 'camp-1', status: 'SENT', affiliateLinkId: 'link-1' },
        { campaignId: 'camp-1', status: 'SENT', affiliateLinkId: 'link-1' },
      ]);
      prisma.salesPost.groupBy.mockImplementation(({ by }: { by: string[] }) => {
        if (by.includes('status')) {
          return Promise.resolve([{ campaignId: 'camp-1', status: 'SENT', _count: { _all: 3 } }]);
        }
        return Promise.resolve([{ campaignId: 'camp-1', affiliateLinkId: 'link-1' }]);
      });
      prisma.affiliateLinkClick.groupBy.mockResolvedValue([
        { affiliateLinkId: 'link-1', _count: { _all: 10 } },
      ]);
      prisma.affiliateLinkClick.count.mockResolvedValue(10);

      const result = await service.getCampaignsOverview('user-1');

      expect(result.campaigns[0].clicks).toBe(10);
    });

    it('com várias campanhas, conta cliques em uma única query (sem N+1)', async () => {
      prisma.campaign.findMany.mockResolvedValue([
        { id: 'camp-1', name: 'A', status: 'ACTIVE' },
        { id: 'camp-2', name: 'B', status: 'ACTIVE' },
        { id: 'camp-3', name: 'C', status: 'ACTIVE' },
      ]);
      prisma.salesPost.groupBy.mockImplementation(({ by }: { by: string[] }) => {
        if (by.includes('status')) {
          return Promise.resolve([
            { campaignId: 'camp-1', status: 'SENT', _count: { _all: 2 } },
            { campaignId: 'camp-2', status: 'SENT', _count: { _all: 1 } },
          ]);
        }
        return Promise.resolve([
          { campaignId: 'camp-1', affiliateLinkId: 'link-1' },
          { campaignId: 'camp-1', affiliateLinkId: 'link-2' },
          { campaignId: 'camp-2', affiliateLinkId: 'link-3' },
        ]);
      });
      prisma.affiliateLinkClick.groupBy.mockResolvedValue([
        { affiliateLinkId: 'link-1', _count: { _all: 4 } },
        { affiliateLinkId: 'link-2', _count: { _all: 6 } },
        { affiliateLinkId: 'link-3', _count: { _all: 3 } },
      ]);

      const result = await service.getCampaignsOverview('user-1');

      expect(prisma.affiliateLinkClick.groupBy).toHaveBeenCalledTimes(1);
      expect(prisma.affiliateLinkClick.count).not.toHaveBeenCalled();
      expect(result.campaigns.map((c) => c.clicks)).toEqual([10, 3, 0]);
    });

    // Overview deixa de depender de um findMany sem take (uma linha por
    // SalesPost); status e links distintos vêm de salesPost.groupBy.
    it('overview obtém status e links distintos por agregação, sem depender de findMany sem agregação para contar', async () => {
      prisma.campaign.findMany.mockResolvedValue([
        { id: 'camp-1', name: 'Campanha', status: 'ACTIVE' },
      ]);
      prisma.salesPost.groupBy.mockImplementation(({ by }: { by: string[] }) => {
        if (by.includes('status')) {
          return Promise.resolve([{ campaignId: 'camp-1', status: 'SENT', _count: { _all: 3 } }]);
        }
        return Promise.resolve([{ campaignId: 'camp-1', affiliateLinkId: 'link-1' }]);
      });
      prisma.affiliateLinkClick.groupBy.mockResolvedValue([]);

      await service.getCampaignsOverview('user-1');

      expect(prisma.salesPost.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({ by: expect.arrayContaining(['campaignId', 'affiliateLinkId']) }),
      );
      expect(prisma.salesPost.findMany).not.toHaveBeenCalled();
    });
  });

  describe('paridade overview/detalhe (contagem de cliques compartilhada)', () => {
    // Mesma implementação (countClicksForLinks) usada pelos dois fluxos:
    // overview e detalhe nunca podem divergir pro mesmo conjunto de dados.
    it('overview e detalhe devolvem a mesma contagem de cliques pro mesmo cenário (3 posts no mesmo link, 10 cliques)', async () => {
      const countSpy = jest.spyOn(
        service as unknown as { countClicksForLinks: (linkIds: string[]) => Promise<number> },
        'countClicksForLinks',
      );

      prisma.campaign.findMany.mockResolvedValue([
        { id: 'camp-1', name: 'Campanha', status: 'ACTIVE' },
      ]);
      prisma.campaign.findFirst.mockResolvedValue({ id: 'camp-1', name: 'Campanha' });
      prisma.salesPost.groupBy.mockImplementation(({ by }: { by: string[] }) => {
        if (by.includes('status')) {
          return Promise.resolve([{ campaignId: 'camp-1', status: 'SENT', _count: { _all: 3 } }]);
        }
        return Promise.resolve([{ campaignId: 'camp-1', affiliateLinkId: 'link-1' }]);
      });
      prisma.affiliateLinkClick.count.mockResolvedValue(10);
      prisma.affiliateLinkClick.groupBy.mockResolvedValue([
        { affiliateLinkId: 'link-1', _count: { _all: 10 } },
      ]);

      const overview = await service.getCampaignsOverview('user-1');
      const detail = await service.getCampaignAnalytics('user-1', 'camp-1');

      expect(overview.campaigns[0].clicks).toBe(10);
      expect(detail.clicks).toBe(10);
      expect(overview.campaigns[0].clicks).toBe(detail.clicks);
      expect(countSpy).toHaveBeenCalledTimes(1);
    });
  });
});
