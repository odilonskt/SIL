import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  InternalServerErrorException,
  NotImplementedException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Marketplace } from '../../../generated/prisma/client';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { ProductData } from './interfaces/marketplace-provider.interface';
import { MarketplacePreviewService } from './marketplace-preview.service';
import { MarketplaceProviderRegistry } from './marketplace-provider.registry';
import { MarketplaceTagsService } from './marketplace-tags.service';
import { ProductPageScannerService } from './product-page-scanner.service';

const ML = 'MERCADO_LIVRE' as Marketplace;
const URL1 = 'https://produto.mercadolivre.com.br/MLB-123';
const DATA = { name: 'Produto' } as unknown as ProductData;

function build() {
  const validateProductUrl = jest
    .fn<Promise<ProductData>, [string, string?]>()
    .mockResolvedValue(DATA);
  const registry = {
    resolve: jest.fn().mockReturnValue({ validateProductUrl }),
    marketplaceFor: (_url: string, chosen?: string) => chosen,
  } as unknown as MarketplaceProviderRegistry;
  const planAccess = {
    assertCanPreviewMarketplace: jest.fn().mockResolvedValue(undefined),
    recordMarketplacePreview: jest.fn().mockResolvedValue(undefined),
  };
  const tags = { getDecryptedTag: jest.fn().mockResolvedValue('{"k":"v"}') };
  const scan = jest
    .fn<Promise<Partial<ProductData>>, [Marketplace, string]>()
    .mockResolvedValue({});
  const service = new MarketplacePreviewService(
    registry,
    planAccess as unknown as PlanAccessService,
    tags as unknown as MarketplaceTagsService,
    { scan } as unknown as ProductPageScannerService,
  );
  return { service, validateProductUrl, planAccess, tags, scan };
}

describe('MarketplacePreviewService (#79, #209)', () => {
  it.each(['http://http2.mlstatic.com/a.jpg', '//http2.mlstatic.com/a.jpg'])(
    'devolve a imagem da loja em https: %s',
    async (imageUrl) => {
      const { service, validateProductUrl } = build();
      validateProductUrl.mockResolvedValue({ ...DATA, imageUrl });

      await expect(service.preview('u1', ML, URL1)).resolves.toMatchObject({
        imageUrl: 'https://http2.mlstatic.com/a.jpg',
      });
    },
  );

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

  it('501 e 503 lançados pelo provider (mensagem nossa) passam como estão', async () => {
    const { service, validateProductUrl } = build();
    for (const e of [
      new NotImplementedException('Catálogo ainda sem prévia'),
      new ServiceUnavailableException('A API exige um token de aplicativo'),
    ]) {
      validateProductUrl.mockRejectedValueOnce(e);
      await expect(service.preview('u1', ML, URL1)).rejects.toBe(e);
    }
  });

  it('erro de validação 4xx do provider passa como está', async () => {
    const { service, validateProductUrl } = build();
    const invalid = new BadRequestException('URL de produto inválida');
    validateProductUrl.mockRejectedValue(invalid);

    await expect(service.preview('u1', ML, URL1)).rejects.toBe(invalid);
  });

  describe('leitura da página do produto (BR-MON-006)', () => {
    const FULL = {
      title: 'Oficial',
      price: 10,
      currency: 'BRL',
      imageUrl: 'https://img.mercadolivre.com.br/a.jpg',
    } as ProductData;

    it('API oficial completa: não lê a página', async () => {
      const { service, validateProductUrl, scan } = build();
      validateProductUrl.mockResolvedValue(FULL);
      await expect(service.preview('u1', ML, URL1)).resolves.toBe(FULL);
      expect(scan).not.toHaveBeenCalled();
    });

    it('só preenche o que a API não trouxe e nunca sobrescreve o oficial', async () => {
      const { service, validateProductUrl, scan } = build();
      validateProductUrl.mockResolvedValue({ title: 'Oficial' } as ProductData);
      scan.mockResolvedValue({
        title: 'Da página',
        price: 99.9,
        currency: 'BRL',
        imageUrl: 'https://img.mercadolivre.com.br/b.jpg',
      });
      await expect(service.preview('u1', ML, URL1)).resolves.toEqual({
        title: 'Oficial',
        price: 99.9,
        currency: 'BRL',
        imageUrl: 'https://img.mercadolivre.com.br/b.jpg',
      });
    });

    it('preço oficial presente: o da página (e a moeda dele) é ignorado', async () => {
      const { service, validateProductUrl, scan } = build();
      validateProductUrl.mockResolvedValue({
        title: 'T',
        price: 5,
        currency: 'BRL',
      } as ProductData);
      scan.mockResolvedValue({
        price: 1,
        currency: 'USD',
        imageUrl: 'https://img.mercadolivre.com.br/c.jpg',
      });
      await expect(service.preview('u1', ML, URL1)).resolves.toEqual({
        title: 'T',
        price: 5,
        currency: 'BRL',
        imageUrl: 'https://img.mercadolivre.com.br/c.jpg',
      });
    });

    it('falha do scanner (inclusive 400 de política) não derruba a pré-visualização', async () => {
      const { service, validateProductUrl, scan, planAccess } = build();
      validateProductUrl.mockResolvedValue({ title: 'T' } as ProductData);
      scan.mockRejectedValue(new BadRequestException('fora da lista'));
      await expect(service.preview('u1', ML, URL1)).resolves.toEqual({ title: 'T' });
      expect(planAccess.recordMarketplacePreview).toHaveBeenCalledWith('u1', ML, {
        cached: false,
        success: true,
      });
    });

    it('resultado completado entra no cache e conta como uma só pré-visualização (cota)', async () => {
      const { service, validateProductUrl, scan, planAccess } = build();
      validateProductUrl.mockResolvedValue({ title: 'T' } as ProductData);
      scan.mockResolvedValue({ price: 7 });
      await service.preview('u1', ML, URL1);
      await expect(service.preview('u1', ML, URL1)).resolves.toEqual({ title: 'T', price: 7 });
      expect(scan).toHaveBeenCalledTimes(1);
      expect(planAccess.recordMarketplacePreview).toHaveBeenCalledTimes(2);
    });

    it('scanner que falhou ou foi limitado: devolve o oficial, mas NÃO cacheia o resultado', async () => {
      const { service, validateProductUrl, scan } = build();
      validateProductUrl.mockResolvedValue({ title: 'T' } as ProductData);
      scan.mockRejectedValueOnce(new Error('RATE_LIMITED'));
      await expect(service.preview('u1', ML, URL1)).resolves.toEqual({ title: 'T' });
      scan.mockResolvedValueOnce({ price: 9 });
      await expect(service.preview('u1', ML, URL1)).resolves.toEqual({ title: 'T', price: 9 });
      expect(scan).toHaveBeenCalledTimes(2);
      expect(validateProductUrl).toHaveBeenCalledTimes(2);
    });

    it('loja sem entrada em PRODUCT_SCAN_HOSTS: nenhuma requisição e devolve o resultado da API', async () => {
      const validateProductUrl = jest.fn().mockResolvedValue({ name: 'Oficial' });
      const registry = {
        resolve: () => ({ validateProductUrl, acceptsTargetUrl: () => true }),
        marketplaceFor: (_url: string, chosen?: string) => chosen,
      } as unknown as MarketplaceProviderRegistry;
      const scanner = new ProductPageScannerService(registry, { get: () => undefined } as never);
      const fetchSpy = jest.spyOn(globalThis, 'fetch');
      const service = new MarketplacePreviewService(
        registry,
        {
          assertCanPreviewMarketplace: jest.fn().mockResolvedValue(undefined),
          recordMarketplacePreview: jest.fn().mockResolvedValue(undefined),
        } as unknown as PlanAccessService,
        { getDecryptedTag: jest.fn().mockResolvedValue(null) } as unknown as MarketplaceTagsService,
        scanner,
      );
      try {
        await expect(
          service.preview('u1', 'LAZADA' as Marketplace, 'https://www.lazada.com/p/1'),
        ).resolves.toEqual({ name: 'Oficial' });
        expect(fetchSpy).not.toHaveBeenCalled();
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('provider recusou (erro): não lê a página', async () => {
      const { service, validateProductUrl, scan } = build();
      validateProductUrl.mockRejectedValue(new BadRequestException('inválida'));
      await service.preview('u1', ML, URL1).catch(() => undefined);
      expect(scan).not.toHaveBeenCalled();
    });
  });
});
