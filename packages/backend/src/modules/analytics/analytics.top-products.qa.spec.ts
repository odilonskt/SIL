import { Test } from '@nestjs/testing';
import { AnalyticsService } from './analytics.service';
import { PrismaService } from '../shared/prisma/prisma.service';

// DEFEITO CONHECIDO (issue [qa] analytics: top-products por link). Ao corrigir, troque `it.failing` por `it`.
describe('AnalyticsService.getUserTopProducts (QA)', () => {
  it.failing('soma os cliques de varios links do mesmo produto numa unica linha', async () => {
    const prisma = {
      affiliateLink: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'l1', productId: 'p1' },
          { id: 'l2', productId: 'p1' },
          { id: 'l3', productId: 'p2' },
        ]),
      },
      affiliateLinkClick: {
        groupBy: jest.fn().mockResolvedValue([
          { affiliateLinkId: 'l1', _count: { id: 5 } },
          { affiliateLinkId: 'l3', _count: { id: 7 } },
          { affiliateLinkId: 'l2', _count: { id: 4 } },
        ]),
      },
    };
    const mod = await Test.createTestingModule({
      providers: [AnalyticsService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    const result = await mod.get(AnalyticsService).getUserTopProducts('u1');
    // p1 = 5 + 4 = 9 cliques, p2 = 7: p1 lidera e aparece uma vez so.
    expect(result).toEqual([
      { productId: 'p1', clickCount: 9 },
      { productId: 'p2', clickCount: 7 },
    ]);
  });
});
