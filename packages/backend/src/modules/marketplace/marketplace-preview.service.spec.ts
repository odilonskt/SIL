import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  InternalServerErrorException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Marketplace } from '../../../generated/prisma/client';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { ProductData } from './interfaces/marketplace-provider.interface';
import { MarketplacePreviewService } from './marketplace-preview.service';
import { MarketplaceProviderRegistry } from './marketplace-provider.registry';
import { MarketplaceTagsService } from './marketplace-tags.service';

const ML = 'MERCADO_LIVRE' as Marketplace;
const URL1 = 'https://produto.mercadolivre.com.br/MLB-123';
const DATA = { name: 'Produto' } as unknown as ProductData;

function build() {
  const validateProductUrl = jest.fn<Promise<ProductData>, [string, string?]>().mockResolvedValue(DATA);
  const registry = {
    resolve: jest.fn().mockReturnValue({ validateProductUrl }),
  } as unknown as MarketplaceProviderRegistry;
  const planAccess = {
    assertCanPreviewMarketplace: jest.fn().mockResolvedValue(undefined),
    recordMarketplacePreview: jest.fn().mockResolvedValue(undefined),
  };
  const tags = { getDecryptedTag: jest.fn().mockResolvedValue('{"k":"v"}') };
  const service = new MarketplacePreviewService(
    registry,
    planAccess as unknown as PlanAccessService,
    tags as unknown as MarketplaceTagsService,
  );
  return { service, validateProductUrl, planAccess, tags };
}

describe('MarketplacePreviewService (#79, #209)', () => {
  it('passa ao provider a credencial do próprio usuário (BR-MKT-002)', async () => {
    const { service, validateProductUrl, tags } = build();
    await service.preview('u1', ML, URL1);
    expect(tags.getDecryptedTag).toHaveBeenCalledWith('u1', ML);
    expect(validateProductUrl).toHaveBeenCalledWith(URL1, '{"k":"v"}');
  });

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
    validateProductUrl.mockRejectedValue(timeout);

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
    validateProductUrl.mockRejectedValueOnce(
      new InternalServerErrorException('chave da eBay não configurada'),
    );

    const err = await service.preview('u1', ML, URL1).catch((e: HttpException) => e);
    expect(err).toBeInstanceOf(ServiceUnavailableException);
    expect(JSON.stringify((err as HttpException).getResponse())).not.toMatch(/eBay/);

    await expect(service.preview('u1', ML, URL1)).resolves.toBe(DATA);
    expect(validateProductUrl).toHaveBeenCalledTimes(2);
  });

  it('erro de validação 4xx do provider passa como está', async () => {
    const { service, validateProductUrl } = build();
    const invalid = new BadRequestException('URL de produto inválida');
    validateProductUrl.mockRejectedValue(invalid);

    await expect(service.preview('u1', ML, URL1)).rejects.toBe(invalid);
  });
});
