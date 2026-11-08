import { UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ApiKeyThrottlerGuard } from '../api-keys/guards/api-key-throttler.guard';
import { ApiKeyGuard, ApiKeyRequest } from '../api-keys/guards/api-key.guard';
import { ApiKeyAuditInterceptor } from '../api-keys/interceptors/api-key-audit.interceptor';
import { PublicProductsController } from './public-products.controller';
import { ProductsService } from './products.service';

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

    it('devolve o resultado do service (que já não traz suggestedByUserId) sem alterar', async () => {
      const result = {
        products: [{ id: 'p1', name: 'A', category: { id: 'c1' } }],
        meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
      };
      service.findAll.mockResolvedValue(result);

      await expect(controller.findAll()).resolves.toBe(result);
    });

    it('repassa categoria e busca', async () => {
      await controller.findAll('3', '20', 'cat-1', 'fone');
      expect(service.findAll).toHaveBeenCalledWith(3, 20, 'cat-1', 'fone');
    });
  });

  describe('random (link de afiliado só do dono da chave)', () => {
    it('delega a findRandomApproved com a categoria e o apiKeyUserId da chave', async () => {
      const request = { apiKeyUserId: 'owner-1', query: {} } as unknown as ApiKeyRequest;

      await expect(controller.random(request, 'cat-1')).resolves.toEqual({ id: 'prod-r' });
      expect(service.findRandomApproved).toHaveBeenCalledWith('cat-1', 'owner-1');
    });

    it('nega (401) sem apiKeyUserId, em vez de consultar com userId undefined', () => {
      const request = { query: {} } as unknown as ApiKeyRequest;

      expect(() => controller.random(request, 'cat-1')).toThrow(UnauthorizedException);
      expect(service.findRandomApproved).not.toHaveBeenCalled();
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
