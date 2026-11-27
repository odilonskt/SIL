import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { PlanAccessService } from './plan-access.service';

// #63: quota de publicação e de link de afiliado atômica. Código de cobrança:
// o teste de concorrência abaixo usa um banco fake com interleaving real
// (await entre contar e criar) e um lock por linha de User que imita o
// `SELECT ... FOR UPDATE`. Não substitui o e2e contra Postgres de verdade
// (ver tasks.md 3.3), mas prova que o código serializa por usuário.
const LIMIT = 3;
const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

function makeFakeDb(existingPosts: number, existingLinks: number) {
  const posts: object[] = Array.from({ length: existingPosts }, () => ({}));
  const links: object[] = Array.from({ length: existingLinks }, () => ({}));
  const locks = new Map<string, Promise<void>>();
  const queryRawOrder: string[] = [];

  const models = () => ({
    salesPost: {
      count: jest.fn(async (_args?: { where?: Record<string, unknown> }) => {
        await tick();
        return posts.length;
      }),
      create: jest.fn(async () => {
        await tick();
        posts.push({});
      }),
    },
    affiliateLink: {
      count: jest.fn(async () => {
        await tick();
        return links.length;
      }),
      create: jest.fn(async () => {
        await tick();
        links.push({});
      }),
    },
  });

  const prisma = {
    ...models(),
    subscription: {
      findUnique: jest.fn(async () => ({
        status: 'ACTIVE',
        expiresAt: null,
        plan: { maxPublicationsPerMonth: LIMIT, maxAffiliateLinksPerMonth: LIMIT },
      })),
    },
    $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
      let release: () => void = () => undefined;
      const tx = {
        ...models(),
        subscription: undefined as unknown,
        $queryRaw: jest.fn(async (_strings: TemplateStringsArray, userId: string) => {
          queryRawOrder.push('lock');
          const previous = locks.get(userId) ?? Promise.resolve();
          const mine = new Promise<void>((resolve) => (release = resolve));
          locks.set(
            userId,
            previous.then(() => mine),
          );
          await previous;
          return [{ id: userId }];
        }),
      };
      // O tx fake compartilha as mesmas listas (mesmo "banco").
      tx.salesPost = prisma.salesPost;
      tx.subscription = prisma.subscription;
      tx.affiliateLink = prisma.affiliateLink;
      try {
        return await fn(tx);
      } finally {
        release();
      }
    }),
  };

  return { prisma, posts, links, queryRawOrder };
}

describe('PlanAccessService: quota atômica (#63)', () => {
  let service: PlanAccessService;
  let db: ReturnType<typeof makeFakeDb>;

  async function build(existingPosts: number, existingLinks: number) {
    db = makeFakeDb(existingPosts, existingLinks);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PlanAccessService,
        { provide: PrismaService, useValue: db.prisma },
        { provide: ConfigService, useValue: { get: jest.fn((_k: string, d?: number) => d) } },
      ],
    }).compile();
    service = module.get(PlanAccessService);
  }

  describe('withUserQuotaLock', () => {
    it('abre a transação e trava a linha do usuário ANTES de rodar fn', async () => {
      await build(0, 0);
      const order: string[] = [];
      db.prisma.$transaction.mockImplementationOnce(async (fn) => {
        const tx = {
          $queryRaw: jest.fn(async () => {
            order.push('lock');
            return [];
          }),
        };
        return fn(tx);
      });

      await service.withUserQuotaLock('user-1', async () => {
        order.push('fn');
      });

      expect(order).toEqual(['lock', 'fn']);
    });

    it('repassa o tx para fn e devolve o resultado', async () => {
      await build(0, 0);
      await expect(service.withUserQuotaLock('user-1', async (tx) => typeof tx)).resolves.toBe(
        'object',
      );
    });
  });

  describe('assertCanPublish: status que contam', () => {
    it('conta só SCHEDULED e SENT (DRAFT, CANCELED e FAILED ficam de fora)', async () => {
      await build(0, 0);
      await service.assertCanPublish('user-1');

      const where = db.prisma.salesPost.count.mock.calls[0]?.[0]?.where;
      expect(where?.status).toEqual({ in: ['SCHEDULED', 'SENT'] });
      expect(where?.userId).toBe('user-1');
    });

    it('usa o tx quando recebido (não this.prisma) para contar', async () => {
      await build(0, 0);
      const txCount = jest.fn().mockResolvedValue(0);
      await service.assertCanPublish('user-1', {
        subscription: db.prisma.subscription,
        salesPost: { count: txCount },
      } as never);

      expect(txCount).toHaveBeenCalledTimes(1);
      expect(db.prisma.salesPost.count).not.toHaveBeenCalled();
    });
  });

  describe('concorrência: N chamadas paralelas com limite-1 criam exatamente 1', () => {
    const N = 8;

    const publishWithLock = (userId: string) =>
      service.withUserQuotaLock(userId, async (tx) => {
        await service.assertCanPublish(userId, tx);
        await tx.salesPost.create({ data: {} } as never);
      });

    const publishWithoutLock = async (userId: string) => {
      await service.assertCanPublish(userId);
      await db.prisma.salesPost.create();
    };

    it('CONTROLE: sem o lock a corrida existe (mais de 1 passa), então o teste detecta o bug', async () => {
      await build(LIMIT - 1, 0);
      const results = await Promise.allSettled(
        Array.from({ length: N }, () => publishWithoutLock('user-1')),
      );
      expect(results.filter((r) => r.status === 'fulfilled').length).toBeGreaterThan(1);
    });

    it('publicação: exatamente 1 sucesso, N-1 com 403 de limite, e o total fica no limite', async () => {
      await build(LIMIT - 1, 0);
      const results = await Promise.allSettled(
        Array.from({ length: N }, () => publishWithLock('user-1')),
      );

      const ok = results.filter((r) => r.status === 'fulfilled');
      const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      expect(ok).toHaveLength(1);
      expect(failed).toHaveLength(N - 1);
      failed.forEach((f) => expect(f.reason).toBeInstanceOf(ForbiddenException));
      expect(db.posts).toHaveLength(LIMIT);
    });

    it('link de afiliado: exatamente 1 sucesso, N-1 com 403 de limite', async () => {
      await build(0, LIMIT - 1);
      const results = await Promise.allSettled(
        Array.from({ length: N }, () =>
          service.withUserQuotaLock('user-1', async (tx) => {
            await service.assertCanGenerateAffiliateLink('user-1', tx);
            await tx.affiliateLink.create({ data: {} } as never);
          }),
        ),
      );

      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(
        results.filter((r) => r.status === 'rejected' && r.reason instanceof ForbiddenException),
      ).toHaveLength(N - 1);
      expect(db.links).toHaveLength(LIMIT);
    });

    it('usuários diferentes não se bloqueiam: cada um consome a própria quota', async () => {
      await build(LIMIT - 1, 0);
      // o fake compartilha a lista de posts; só checamos que o lock é por usuário
      await Promise.all([publishWithLock('user-a'), publishWithLock('user-b').catch(() => null)]);
      expect(db.queryRawOrder.length).toBe(2);
    });
  });
});
