import { Test } from '@nestjs/testing';
import { AnalyticsService } from './analytics.service';
import { PrismaService } from '../shared/prisma/prisma.service';

type Link = { id: string; productId: string | null; userId: string };
type Click = { affiliateLinkId: string; n: number };

// Prisma falso que respeita o filtro por dono, para provar isolamento entre usuarios.
const build = async (links: Link[], clicks: Click[], products: { id: string; name: string }[]) => {
  const prisma = {
    affiliateLink: {
      findMany: jest.fn(({ where }) =>
        Promise.resolve(
          links
            .filter((l) => where.id.in.includes(l.id) && l.userId === where.userId)
            .map(({ id, productId }) => ({ id, productId })),
        ),
      ),
    },
    affiliateLinkClick: {
      groupBy: jest.fn(({ where }) =>
        Promise.resolve(
          clicks
            .filter(
              (c) =>
                links.find((l) => l.id === c.affiliateLinkId)?.userId ===
                where.affiliateLink.userId,
            )
            .map((c) => ({ affiliateLinkId: c.affiliateLinkId, _count: { id: c.n } })),
        ),
      ),
    },
    product: {
      findMany: jest.fn(({ where }) =>
        Promise.resolve(products.filter((p) => where.id.in.includes(p.id))),
      ),
    },
  };
  const mod = await Test.createTestingModule({
    providers: [AnalyticsService, { provide: PrismaService, useValue: prisma }],
  }).compile();
  return { service: mod.get(AnalyticsService), prisma };
};

describe('AnalyticsService.getUserTopProducts (QA)', () => {
  it('soma os cliques de varios links do mesmo produto numa unica linha, com name', async () => {
    const { service } = await build(
      [
        { id: 'l1', productId: 'p1', userId: 'u1' },
        { id: 'l2', productId: 'p1', userId: 'u1' },
        { id: 'l3', productId: 'p2', userId: 'u1' },
      ],
      [
        { affiliateLinkId: 'l1', n: 5 },
        { affiliateLinkId: 'l3', n: 7 },
        { affiliateLinkId: 'l2', n: 4 },
      ],
      [
        { id: 'p1', name: 'Produto 1' },
        { id: 'p2', name: 'Produto 2' },
      ],
    );
    expect(await service.getUserTopProducts('u1')).toEqual([
      { productId: 'p1', name: 'Produto 1', clickCount: 9 },
      { productId: 'p2', name: 'Produto 2', clickCount: 7 },
    ]);
  });

  it('aplica o corte depois da soma (11 produtos, um com 3 links de 2 cliques)', async () => {
    const links: Link[] = [];
    const clicks: Click[] = [];
    const products: { id: string; name: string }[] = [];
    for (let i = 0; i < 10; i++) {
      products.push({ id: `p${i}`, name: `P${i}` });
      links.push({ id: `l${i}`, productId: `p${i}`, userId: 'u1' });
      clicks.push({ affiliateLinkId: `l${i}`, n: 5 });
    }
    products.push({ id: 'multi', name: 'Multi' });
    for (const k of ['a', 'b', 'c']) {
      links.push({ id: `m${k}`, productId: 'multi', userId: 'u1' });
      clicks.push({ affiliateLinkId: `m${k}`, n: 2 });
    }
    const { service } = await build(links, clicks, products);
    const result = await service.getUserTopProducts('u1');
    expect(result).toHaveLength(10);
    expect(result[0]).toEqual({ productId: 'multi', name: 'Multi', clickCount: 6 });
  });

  it('ignora link sem produto', async () => {
    const { service } = await build(
      [
        { id: 'l1', productId: null, userId: 'u1' },
        { id: 'l2', productId: 'p1', userId: 'u1' },
      ],
      [
        { affiliateLinkId: 'l1', n: 8 },
        { affiliateLinkId: 'l2', n: 1 },
      ],
      [{ id: 'p1', name: 'P1' }],
    );
    expect(await service.getUserTopProducts('u1')).toEqual([
      { productId: 'p1', name: 'P1', clickCount: 1 },
    ]);
  });

  it('descarta do top o produto apagado ou sem nome', async () => {
    const { service } = await build(
      [
        { id: 'l1', productId: 'gone', userId: 'u1' },
        { id: 'l2', productId: 'p1', userId: 'u1' },
      ],
      [
        { affiliateLinkId: 'l1', n: 9 },
        { affiliateLinkId: 'l2', n: 1 },
      ],
      [{ id: 'p1', name: 'P1' }],
    );
    expect(await service.getUserTopProducts('u1')).toEqual([
      { productId: 'p1', name: 'P1', clickCount: 1 },
    ]);
  });

  it('devolve [] sem links ou sem cliques', async () => {
    const { service } = await build([], [], []);
    expect(await service.getUserTopProducts('u1')).toEqual([]);
  });

  it('usuario A nao ve produto de B', async () => {
    const { service, prisma } = await build(
      [
        { id: 'la', productId: 'pA', userId: 'A' },
        { id: 'lb', productId: 'pB', userId: 'B' },
      ],
      [
        { affiliateLinkId: 'la', n: 1 },
        { affiliateLinkId: 'lb', n: 99 },
      ],
      [
        { id: 'pA', name: 'A' },
        { id: 'pB', name: 'B' },
      ],
    );
    expect(await service.getUserTopProducts('A')).toEqual([
      { productId: 'pA', name: 'A', clickCount: 1 },
    ]);
    expect(prisma.affiliateLinkClick.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({ where: { affiliateLink: { userId: 'A' }, isBot: false } }),
    );
    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { in: ['pA'] } } }),
    );
  });
});
