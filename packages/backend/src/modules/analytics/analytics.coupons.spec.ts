import { AnalyticsService } from './analytics.service';

describe('AnalyticsService.getUserCouponClicks', () => {
  it('filtra por userId e soma cliques por cupom', async () => {
    const prisma = {
      affiliateLink: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'l1', couponId: 'c1' },
          { id: 'l2', couponId: 'c1' },
          { id: 'l3', couponId: 'c2' },
        ]),
      },
      affiliateLinkClick: {
        groupBy: jest.fn().mockResolvedValue([
          { affiliateLinkId: 'l1', _count: { id: 2 } },
          { affiliateLinkId: 'l2', _count: { id: 3 } },
          { affiliateLinkId: 'l3', _count: { id: 7 } },
        ]),
      },
    };
    const svc = new AnalyticsService(prisma as never);
    const r = await svc.getUserCouponClicks('userA');
    expect(prisma.affiliateLink.findMany.mock.calls[0][0].where).toEqual({
      userId: 'userA',
      couponId: { not: null },
    });
    expect(prisma.affiliateLinkClick.groupBy.mock.calls[0][0].where).toEqual({
      affiliateLinkId: { in: ['l1', 'l2', 'l3'] },
      isBot: false,
    });
    expect(r).toEqual([
      { couponId: 'c2', clickCount: 7 },
      { couponId: 'c1', clickCount: 5 },
    ]);
  });

  it('cupom nunca compartilhado / usuario sem links de cupom: lista vazia, sem erro', async () => {
    const prisma = {
      affiliateLink: { findMany: jest.fn().mockResolvedValue([]) },
      affiliateLinkClick: { groupBy: jest.fn().mockResolvedValue([]) },
    };
    const svc = new AnalyticsService(prisma as never);
    await expect(svc.getUserCouponClicks('userB')).resolves.toEqual([]);
    expect(prisma.affiliateLinkClick.groupBy.mock.calls[0][0].where).toEqual({
      affiliateLinkId: { in: [] },
      isBot: false,
    });
  });
});
