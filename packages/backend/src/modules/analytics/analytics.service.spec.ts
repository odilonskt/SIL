import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AnalyticsService } from './analytics.service';
import { PrismaService } from '../shared/prisma/prisma.service';

interface PrismaMock {
  campaign: { findFirst: jest.Mock; findMany: jest.Mock };
  salesPost: { findMany: jest.Mock };
  affiliateLinkClick: { count: jest.Mock; groupBy: jest.Mock };
  affiliateLink: { findMany: jest.Mock };
}

describe('AnalyticsService', () => {
  let service: AnalyticsService;
  let prisma: PrismaMock;

  beforeEach(async () => {
    prisma = {
      campaign: { findFirst: jest.fn(), findMany: jest.fn() },
      salesPost: { findMany: jest.fn() },
      affiliateLinkClick: { count: jest.fn(), groupBy: jest.fn() },
      affiliateLink: { findMany: jest.fn() },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [AnalyticsService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<AnalyticsService>(AnalyticsService);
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

    it('calcula publicações, falhas e CTR corretamente', async () => {
      prisma.campaign.findFirst.mockResolvedValue({ id: 'camp-1', name: 'Campanha' });
      prisma.salesPost.findMany.mockResolvedValue([
        { status: 'SENT', affiliateLinkId: 'link-1' },
        { status: 'SENT', affiliateLinkId: 'link-1' },
        { status: 'FAILED', affiliateLinkId: null },
      ]);
      prisma.affiliateLinkClick.count.mockResolvedValue(4);

      const result = await service.getCampaignAnalytics('user-1', 'camp-1');

      expect(result.publications).toBe(2);
      expect(result.failedPublications).toBe(1);
      expect(result.clicks).toBe(4);
      expect(result.ctr).toBe(2);
    });

    // Critério (#106): "user-agent de robô conhecido ... fica fora das
    // contagens do usuário".
    it('dado que há cliques marcados como robô, quando calcula a contagem, então exclui isBot=true', async () => {
      prisma.campaign.findFirst.mockResolvedValue({ id: 'camp-1', name: 'Campanha' });
      prisma.salesPost.findMany.mockResolvedValue([{ status: 'SENT', affiliateLinkId: 'link-1' }]);
      prisma.affiliateLinkClick.count.mockResolvedValue(0);

      await service.getCampaignAnalytics('user-1', 'camp-1');

      expect(prisma.affiliateLinkClick.count).toHaveBeenCalledWith({
        where: { affiliateLinkId: { in: ['link-1'] }, isBot: false },
      });
    });

    it('nunca fabrica conversões/receita estimada sem uma fonte real', async () => {
      prisma.campaign.findFirst.mockResolvedValue({ id: 'camp-1', name: 'Campanha' });
      prisma.salesPost.findMany.mockResolvedValue([]);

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
  });
});
