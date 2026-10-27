import { Test, TestingModule } from '@nestjs/testing';
import { ApiKeyThrottlerGuard } from '../api-keys/guards/api-key-throttler.guard';
import { ApiKeyGuard } from '../api-keys/guards/api-key.guard';
import { ApiKeyAuditInterceptor } from '../api-keys/interceptors/api-key-audit.interceptor';
import { ProductsService } from './products.service';
import { PublicProductsController } from './public-products.controller';

describe('PublicProductsController', () => {
  let controller: PublicProductsController;
  let service: { findAll: jest.Mock; findRandomApproved: jest.Mock };

  beforeEach(async () => {
    service = {
      findAll: jest.fn().mockResolvedValue({ products: [] }),
      findRandomApproved: jest.fn(),
    };
    const allow = { canActivate: () => true };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [PublicProductsController],
      providers: [{ provide: ProductsService, useValue: service }],
    })
      .overrideGuard(ApiKeyGuard)
      .useValue(allow)
      .overrideGuard(ApiKeyThrottlerGuard)
      .useValue(allow)
      .overrideInterceptor(ApiKeyAuditInterceptor)
      .useValue({ intercept: (_c: unknown, next: { handle: () => unknown }) => next.handle() })
      .compile();

    controller = module.get(PublicProductsController);
  });

  it('repassa filtros e paginação para o serviço (que só lista aprovados)', async () => {
    await controller.list('2', '20', 'cat-1', 'fone');
    expect(service.findAll).toHaveBeenCalledWith(2, 20, 'cat-1', 'fone');
  });

  it('limita limit a 50', async () => {
    await controller.list('1', '5000');
    expect(service.findAll).toHaveBeenCalledWith(1, 50, undefined, undefined);
  });

  it('usa padrões seguros para page/limit inválidos', async () => {
    await controller.list('abc', '-3');
    expect(service.findAll).toHaveBeenCalledWith(1, 1, undefined, undefined);
    await controller.list(undefined, undefined);
    expect(service.findAll).toHaveBeenLastCalledWith(1, 10, undefined, undefined);
  });
});
