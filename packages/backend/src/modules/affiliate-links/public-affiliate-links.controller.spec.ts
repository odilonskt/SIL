import { UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ApiKeyThrottlerGuard } from '../api-keys/guards/api-key-throttler.guard';
import { ApiKeyGuard, ApiKeyRequest } from '../api-keys/guards/api-key.guard';
import { ApiKeyAuditInterceptor } from '../api-keys/interceptors/api-key-audit.interceptor';
import { AffiliateLinksService } from './affiliate-links.service';
import { PublicAffiliateLinksController } from './public-affiliate-links.controller';

describe('PublicAffiliateLinksController', () => {
  let controller: PublicAffiliateLinksController;
  let service: { findAll: jest.Mock };

  beforeEach(async () => {
    service = { findAll: jest.fn().mockResolvedValue([]) };

    // Auth/limite/auditoria reais são cobertos em api-keys/public-api.http.spec.ts.
    const module: TestingModule = await Test.createTestingModule({
      controllers: [PublicAffiliateLinksController],
      providers: [{ provide: AffiliateLinksService, useValue: service }],
    })
      .overrideGuard(ApiKeyGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(ApiKeyThrottlerGuard)
      .useValue({ canActivate: () => true })
      .overrideInterceptor(ApiKeyAuditInterceptor)
      .useValue({ intercept: (_: unknown, next: { handle: () => unknown }) => next.handle() })
      .compile();

    controller = module.get(PublicAffiliateLinksController);
  });

  it('passa ao service o userId do dono da chave', async () => {
    const request = { apiKeyUserId: 'owner-1', query: {} } as unknown as ApiKeyRequest;

    await controller.findAll(request);

    expect(service.findAll).toHaveBeenCalledWith('owner-1');
  });

  it('ignora um userId enviado na query', async () => {
    const request = {
      apiKeyUserId: 'owner-1',
      query: { userId: 'victim-2' },
    } as unknown as ApiKeyRequest;

    await controller.findAll(request);

    expect(service.findAll).toHaveBeenCalledTimes(1);
    expect(service.findAll).toHaveBeenCalledWith('owner-1');
  });

  it('nega (401) se a rota rodar sem apiKeyUserId, em vez de consultar com userId undefined', () => {
    const request = { query: {} } as unknown as ApiKeyRequest;

    expect(() => controller.findAll(request)).toThrow(UnauthorizedException);
    expect(service.findAll).not.toHaveBeenCalled();
  });
});
