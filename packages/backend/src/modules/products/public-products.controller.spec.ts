import { UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ApiKeyThrottlerGuard } from '../api-keys/guards/api-key-throttler.guard';
import { ApiKeyGuard, ApiKeyRequest } from '../api-keys/guards/api-key.guard';
import { ApiKeyAuditInterceptor } from '../api-keys/interceptors/api-key-audit.interceptor';
import { PublicProductsController } from './public-products.controller';
import { ProductsService } from './products.service';

const requestOf = (apiKeyUserId?: string) =>
  ({ apiKeyUserId, query: {} }) as unknown as ApiKeyRequest;

describe('PublicProductsController', () => {
  let controller: PublicProductsController;
  let service: {
    findAll: jest.Mock;
    findRandomApproved: jest.Mock;
    findApprovedSummary: jest.Mock;
    findOne: jest.Mock;
  };

  beforeEach(async () => {
    service = {
      findAll: jest.fn().mockResolvedValue({ products: [], meta: {} }),
      findRandomApproved: jest.fn().mockResolvedValue({ id: 'prod-r' }),
      findApprovedSummary: jest.fn().mockResolvedValue({ id: 'prod-1' }),
      findOne: jest.fn(),
    };

    // Auth/limite/auditoria são cobertos em api-keys/public-api.http.spec.ts.
    const module: TestingModule = await Test.createTestingModule({
      controllers: [PublicProductsController],
      providers: [{ provide: ProductsService, useValue: service }],
    })
      .overrideGuard(ApiKeyGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(ApiKeyThrottlerGuard)
      .useValue({ canActivate: () => true })
      .overrideInterceptor(ApiKeyAuditInterceptor)
      .useValue({ intercept: (_: unknown, next: { handle: () => unknown }) => next.handle() })
      .compile();

    controller = module.get(PublicProductsController);
  });

  describe('findAll', () => {
    it('usa page=1 e limit=10 quando não informados', async () => {
      await controller.findAll();
      expect(service.findAll).toHaveBeenCalledWith(1, 10, undefined, undefined);
    });

    it('limita limit acima de 50 a 50', async () => {
      await controller.findAll('1', '500');
      expect(service.findAll).toHaveBeenCalledWith(1, 50, undefined, undefined);
    });

    it('usa o padrão quando limit não é numérico (limit=abc)', async () => {
      await controller.findAll('2', 'abc');
      expect(service.findAll).toHaveBeenCalledWith(2, 10, undefined, undefined);
    });

    it('força limit mínimo 1 e page mínima 1', async () => {
      await controller.findAll('0', '0');
      expect(service.findAll).toHaveBeenCalledWith(1, 1, undefined, undefined);

      await controller.findAll('-3', '-1');
      expect(service.findAll).toHaveBeenLastCalledWith(1, 1, undefined, undefined);
    });

    it('page não numérica vira 1', async () => {
      await controller.findAll('abc', '5');
      expect(service.findAll).toHaveBeenCalledWith(1, 5, undefined, undefined);
    });

    it('remove suggestedByUserId de cada produto e mantém meta e demais campos', async () => {
      const meta = { total: 2, page: 1, limit: 10, totalPages: 1 };
      service.findAll.mockResolvedValue({
        products: [
          { id: 'p1', name: 'A', suggestedByUserId: 'user-9', category: { id: 'c1' } },
          { id: 'p2', name: 'B', suggestedByUserId: null, category: { id: 'c1' } },
        ],
        meta,
      });

      const result = await controller.findAll();

      expect(result.meta).toEqual(meta);
      expect(result.products).toEqual([
        { id: 'p1', name: 'A', category: { id: 'c1' } },
        { id: 'p2', name: 'B', category: { id: 'c1' } },
      ]);
      result.products.forEach((product) => expect(product).not.toHaveProperty('suggestedByUserId'));
    });

    it('repassa categoria e busca', async () => {
      await controller.findAll('3', '20', 'cat-1', 'fone');
      expect(service.findAll).toHaveBeenCalledWith(3, 20, 'cat-1', 'fone');
    });
  });

  describe('random (API por chave: só o link do dono da chave)', () => {
    it('repassa ao service a categoria e o dono da chave (request.apiKeyUserId)', async () => {
      await expect(controller.random(requestOf('owner-1'), 'cat-1')).resolves.toEqual({
        id: 'prod-r',
      });
      expect(service.findRandomApproved).toHaveBeenCalledWith('cat-1', 'owner-1');
    });

    it('ignora um userId enviado na query: o dono vem sempre da chave', async () => {
      const request = {
        apiKeyUserId: 'owner-1',
        query: { userId: 'victim-2' },
      } as unknown as ApiKeyRequest;

      await controller.random(request);

      expect(service.findRandomApproved).toHaveBeenCalledWith(undefined, 'owner-1');
    });

    it('nega (401) se a rota rodar sem apiKeyUserId, em vez de consultar com userId undefined', () => {
      expect(() => controller.random(requestOf(undefined), 'cat-1')).toThrow(UnauthorizedException);
      expect(service.findRandomApproved).not.toHaveBeenCalled();
    });

    // Controller e ProductsService reais; só o Prisma é simulado. Emula o filtro de `affiliateLinks`
    // sobre uma "tabela" em memória (como o banco faz): o produto sorteado tem um link de A e outro de B.
    describe('com o ProductsService real', () => {
      const links = [
        { userId: 'owner-b', generatedUrl: 'https://b.test/tag-b', marketplace: 'AMAZON' },
        { userId: 'owner-a', generatedUrl: 'https://a.test/tag-a', marketplace: 'AMAZON' },
      ];
      let realController: PublicProductsController;

      beforeEach(() => {
        const prisma = {
          product: {
            count: jest.fn().mockResolvedValue(1),
            findMany: jest.fn(
              ({
                select,
              }: {
                select: { affiliateLinks: { where?: { userId: string }; take: number } };
              }) => {
                const { where, take } = select.affiliateLinks;
                const own = links.filter((link) => !where || link.userId === where.userId);
                return Promise.resolve([
                  {
                    id: 'prod-1',
                    affiliateLinks: own
                      .slice(0, take)
                      .map(({ generatedUrl, marketplace }) => ({ generatedUrl, marketplace })),
                  },
                ]);
              },
            ),
          },
        };
        realController = new PublicProductsController(
          new ProductsService(prisma as never, {} as never, {} as never),
        );
      });

      it('chave de A, que tem link para o produto: devolve só o link de A', async () => {
        const product = await realController.random(requestOf('owner-a'));

        expect(product.affiliateLinks).toEqual([
          { generatedUrl: 'https://a.test/tag-a', marketplace: 'AMAZON' },
        ]);
      });

      it('chave de um dono sem link (só A e B têm): lista vazia, nunca o link de outro', async () => {
        const product = await realController.random(requestOf('owner-c'));

        expect(product.affiliateLinks).toEqual([]);
        expect(JSON.stringify(product)).not.toContain('b.test');
      });
    });
  });

  it('findOne usa o detalhe enxuto (sem feedbacks, sem view log), nunca ProductsService.findOne', async () => {
    await controller.findOne('11111111-1111-4111-8111-111111111111');
    expect(service.findApprovedSummary).toHaveBeenCalledWith(
      '11111111-1111-4111-8111-111111111111',
    );
    expect(service.findOne).not.toHaveBeenCalled();
  });

  it('declara a rota random antes de :id (senão :id capturaria "random")', () => {
    const proto = PublicProductsController.prototype as unknown as Record<string, unknown>;
    const handlerOrder = Object.getOwnPropertyNames(proto).filter((name) =>
      ['random', 'findOne'].includes(name),
    );
    expect(handlerOrder).toEqual(['random', 'findOne']);
  });
});
