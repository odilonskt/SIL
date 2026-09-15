import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AnalyticsService } from './analytics.service';
import { PrismaService } from '../shared/prisma/prisma.service';

interface PrismaMock {
  campaign: { findFirst: jest.Mock; findMany: jest.Mock };
  salesPost: { findMany: jest.Mock };
  affiliateLinkClick: { count: jest.Mock; groupBy: jest.Mock };
}

describe('AnalyticsService', () => {
  let service: AnalyticsService;
  let prisma: PrismaMock;

  beforeEach(async () => {
    prisma = {
      campaign: { findFirst: jest.fn(), findMany: jest.fn() },
      salesPost: { findMany: jest.fn() },
      affiliateLinkClick: { count: jest.fn(), groupBy: jest.fn() },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [AnalyticsService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<AnalyticsService>(AnalyticsService);
  });

  describe('getCampaignAnalytics', () => {
    it('lança NotFoundException pra uma campanha de outro usuário (não vaza 403 vs. 404)', async () => {
      // findFirst já filtra por { id, userId } — simula "não encontrada
      // pra este usuário" independente de existir pra outro.
      prisma.campaign.findFirst.mockResolvedValue(null);

      await expect(
        service.getCampaignAnalytics('user-1', 'other-users-campaign'),
      ).rejects.toThrow(NotFoundException);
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
