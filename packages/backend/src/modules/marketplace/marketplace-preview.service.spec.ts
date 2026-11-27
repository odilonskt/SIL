import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  InternalServerErrorException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { NotImplementedException } from '@nestjs/common';
import { Marketplace } from '../../../generated/prisma/client';
import { markOutboundCall } from '../shared/http/outbound-call-tracker';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { ProductData } from './interfaces/marketplace-provider.interface';
import { MarketplacePreviewService } from './marketplace-preview.service';
import { MarketplaceProviderRegistry } from './marketplace-provider.registry';

const ML = 'MERCADO_LIVRE' as Marketplace;
const URL1 = 'https://produto.mercadolivre.com.br/MLB-123';
const DATA = { name: 'Produto' } as unknown as ProductData;

function build() {
  const validateProductUrl = jest.fn<Promise<ProductData>, [string]>().mockResolvedValue(DATA);
  const registry = {
    resolve: jest.fn().mockReturnValue({ validateProductUrl }),
  } as unknown as MarketplaceProviderRegistry;
  const planAccess = {
    assertCanPreviewMarketplace: jest.fn().mockResolvedValue(undefined),
    recordMarketplacePreview: jest.fn().mockResolvedValue(undefined),
  };
  const service = new MarketplacePreviewService(
    registry,
    planAccess as unknown as PlanAccessService,
  );
  return { service, validateProductUrl, planAccess };
}

describe('MarketplacePreviewService (#79, #209)', () => {
  it('plano sem direito (403) ou cota estourada (429): não chama o provider nem registra', async () => {
    for (const denial of [new ForbiddenException('sem plano'), new HttpException('cota', 429)]) {
      const { service, validateProductUrl, planAccess } = build();
      planAccess.assertCanPreviewMarketplace.mockRejectedValue(denial);

      await expect(service.preview('u1', ML, URL1)).rejects.toBe(denial);

      expect(validateProductUrl).not.toHaveBeenCalled();
      expect(planAccess.recordMarketplacePreview).not.toHaveBeenCalled();
    }
  });

  it('a mesma URL repetida usa o cache: uma única chamada ao provider, a segunda registrada como cached', async () => {
    const { service, validateProductUrl, planAccess } = build();

    await expect(service.preview('u1', ML, URL1)).resolves.toBe(DATA);
    await expect(service.preview('u1', ML, `${URL1}/?utm_source=x#topo`)).resolves.toBe(DATA);

    expect(validateProductUrl).toHaveBeenCalledTimes(1);
    expect(planAccess.recordMarketplacePreview.mock.calls).toEqual([
      ['u1', ML, { cached: false, success: true }],
      ['u1', ML, { cached: true, success: true }],
    ]);
  });

  it('o cache vale para outro usuário, mas a cota e o registro seguem escopados por userId', async () => {
    const { service, validateProductUrl, planAccess } = build();

    await service.preview('u1', ML, URL1);
    await service.preview('u2', ML, URL1);

    expect(validateProductUrl).toHaveBeenCalledTimes(1);
    expect(planAccess.assertCanPreviewMarketplace.mock.calls.map(([id]) => id)).toEqual([
      'u1',
      'u2',
    ]);
    expect(planAccess.recordMarketplacePreview.mock.calls.map(([id]) => id)).toEqual(['u1', 'u2']);
  });

  it('timeout do provider -> 503 amigável, sem repassar o corpo/mensagem do provedor, e gasta cota', async () => {
    const { service, validateProductUrl, planAccess } = build();
    const timeout = new Error('{"error":"invalid_client","client_secret":"SEGREDO-DO-PROVEDOR"}');
    timeout.name = 'TimeoutError';
    validateProductUrl.mockImplementation(() => {
      markOutboundCall();
      return Promise.reject(timeout);
    });

    const err = await service.preview('u1', ML, URL1).catch((e: HttpException) => e);

    expect(err).toBeInstanceOf(ServiceUnavailableException);
    expect(JSON.stringify((err as HttpException).getResponse())).not.toMatch(
      /SEGREDO|invalid_client/,
    );
    expect(planAccess.recordMarketplacePreview).toHaveBeenCalledWith('u1', ML, {
      cached: false,
      success: false,
    });
  });

  it('erro 5xx do provider (ex.: credencial ausente) também vira 503 genérico e não é cacheado', async () => {
    const { service, validateProductUrl } = build();
    validateProductUrl.mockImplementationOnce(() => {
      markOutboundCall();
      return Promise.reject(new InternalServerErrorException('EBAY_CLIENT_ID não configurada'));
    });

    const err = await service.preview('u1', ML, URL1).catch((e: HttpException) => e);
    expect(err).toBeInstanceOf(ServiceUnavailableException);
    expect(JSON.stringify((err as HttpException).getResponse())).not.toMatch(/EBAY_CLIENT_ID/);

    await expect(service.preview('u1', ML, URL1)).resolves.toBe(DATA);
    expect(validateProductUrl).toHaveBeenCalledTimes(2);
  });

  it('4xx de validação local (URL/host/ID, sem chamada externa) passa como está e NÃO grava uso', async () => {
    const { service, validateProductUrl, planAccess } = build();
    const invalid = new BadRequestException('URL de produto inválida');
    validateProductUrl.mockRejectedValue(invalid);

    await expect(service.preview('u1', ML, URL1)).rejects.toBe(invalid);
    expect(planAccess.recordMarketplacePreview).not.toHaveBeenCalled();
  });

  it('4xx DEPOIS da chamada externa (ex.: produto não encontrado na API) passa como está e gasta cota', async () => {
    const { service, validateProductUrl, planAccess } = build();
    const notFound = new BadRequestException('Produto não encontrado na API do Mercado Livre');
    validateProductUrl.mockImplementation(async () => {
      markOutboundCall();
      await Promise.resolve();
      throw notFound;
    });

    await expect(service.preview('u1', ML, URL1)).rejects.toBe(notFound);
    expect(planAccess.recordMarketplacePreview).toHaveBeenCalledWith('u1', ML, {
      cached: false,
      success: false,
    });
  });

  it('501 (loja sem consulta de produto, ex.: Amazon/Awin) passa como está, não vira 503 e NÃO grava uso', async () => {
    const { service, validateProductUrl, planAccess } = build();
    const notImplemented = new NotImplementedException('não expõe dados de produto');
    validateProductUrl.mockRejectedValue(notImplemented);

    const err = await service.preview('u1', ML, URL1).catch((e: HttpException) => e);
    expect(err).toBe(notImplemented);
    expect((err as HttpException).getStatus()).toBe(501);
    expect(planAccess.recordMarketplacePreview).not.toHaveBeenCalled();
  });

  it('5xx sem nenhuma chamada externa (ex.: credencial ausente antes do fetch) vira 503 mas não gasta cota', async () => {
    const { service, validateProductUrl, planAccess } = build();
    validateProductUrl.mockRejectedValue(
      new InternalServerErrorException('SEGREDO não configurada'),
    );

    const err = await service.preview('u1', ML, URL1).catch((e: HttpException) => e);
    expect(err).toBeInstanceOf(ServiceUnavailableException);
    expect(planAccess.recordMarketplacePreview).not.toHaveBeenCalled();
  });

  it('falha do banco ao gravar o uso não mascara o erro do provider nem o sucesso', async () => {
    const { service, validateProductUrl, planAccess } = build();
    planAccess.recordMarketplacePreview.mockRejectedValue(new Error('db down'));

    validateProductUrl.mockImplementationOnce(() => {
      markOutboundCall();
      return Promise.reject(new Error('ECONNRESET'));
    });
    const err = await service.preview('u1', ML, URL1).catch((e: HttpException) => e);
    expect(err).toBeInstanceOf(ServiceUnavailableException);

    await expect(service.preview('u1', ML, URL1)).resolves.toBe(DATA);
  });
});
