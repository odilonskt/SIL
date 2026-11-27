import { ConfigService } from '@nestjs/config';
import { MarketplaceProviderRegistry } from '../marketplace/marketplace-provider.registry';
import { PrismaService } from '../shared/prisma/prisma.service';
import {
  PRODUCT_PRICE_UP_MESSAGE,
  PRODUCT_UNAVAILABLE_MESSAGE,
  ProductCheckService,
} from './product-check.service';

describe('ProductCheckService', () => {
  let service: ProductCheckService;
  let prisma: { affiliateLink: { findFirst: jest.Mock } };
  let validateProductUrl: jest.Mock;
  let registry: { resolve: jest.Mock };
  let env: Record<string, unknown>;

  beforeEach(() => {
    jest.useFakeTimers();
    env = {};
    validateProductUrl = jest.fn();
    registry = { resolve: jest.fn().mockReturnValue({ validateProductUrl }) };
    prisma = {
      affiliateLink: {
        findFirst: jest.fn().mockResolvedValue({
          marketplace: 'EBAY',
          input: 'https://ebay.com/itm/1',
          product: { price: 100 },
        }),
      },
    };
    const config = { get: (key: string, fallback?: unknown) => env[key] ?? fallback };
    service = new ProductCheckService(
      prisma as unknown as PrismaService,
      registry as unknown as MarketplaceProviderRegistry,
      config as unknown as ConfigService,
      { getDecryptedTag: jest.fn().mockResolvedValue(null) } as never,
    );
  });
  afterEach(() => jest.useRealTimers());

  it('sem link de afiliado não confere nada', async () => {
    await expect(service.blockReason('u1', null)).resolves.toBeNull();
    expect(prisma.affiliateLink.findFirst).not.toHaveBeenCalled();
  });

  it('escopa o link pelo dono', async () => {
    validateProductUrl.mockResolvedValue({ title: 'x' });
    await service.blockReason('u1', 'link-1');
    expect(prisma.affiliateLink.findFirst.mock.calls[0][0].where).toEqual({
      id: 'link-1',
      userId: 'u1',
    });
  });

  it.each(['OUT_OF_STOCK', 'sold_out', 'paused'])('produto %s não é publicado', async (state) => {
    validateProductUrl.mockResolvedValue({ title: 'x', availability: state });
    await expect(service.blockReason('u1', 'link-1')).resolves.toBe(PRODUCT_UNAVAILABLE_MESSAGE);
  });

  it('em estoque e preço dentro da tolerância publica', async () => {
    validateProductUrl.mockResolvedValue({ title: 'x', availability: 'IN_STOCK', price: 104 });
    await expect(service.blockReason('u1', 'link-1')).resolves.toBeNull();
  });

  it('preço acima da tolerância segura o post; queda de preço não', async () => {
    validateProductUrl.mockResolvedValue({ title: 'x', price: 106 });
    await expect(service.blockReason('u1', 'link-1')).resolves.toBe(PRODUCT_PRICE_UP_MESSAGE);
    validateProductUrl.mockResolvedValue({ title: 'x', price: 60 });
    await expect(service.blockReason('u1', 'link-1')).resolves.toBeNull();
  });

  it('usa a tolerância configurada', async () => {
    env.PRODUCT_PRICE_TOLERANCE_PERCENT = 10;
    validateProductUrl.mockResolvedValue({ title: 'x', price: 106 });
    await expect(service.blockReason('u1', 'link-1')).resolves.toBeNull();
  });

  it('sem preço de referência no produto só confere a disponibilidade', async () => {
    prisma.affiliateLink.findFirst.mockResolvedValue({
      marketplace: 'EBAY',
      input: 'u',
      product: { price: null },
    });
    validateProductUrl.mockResolvedValue({ title: 'x', price: 999 });
    await expect(service.blockReason('u1', 'link-1')).resolves.toBeNull();
  });

  it('falha aberta: erro do provider, marketplace sem provider e provider sem dados publicam', async () => {
    validateProductUrl.mockRejectedValue(new Error('429'));
    await expect(service.blockReason('u1', 'link-1')).resolves.toBeNull();

    registry.resolve.mockImplementation(() => {
      throw new Error('não implementado');
    });
    await expect(service.blockReason('u1', 'link-1')).resolves.toBeNull();

    registry.resolve.mockReturnValue({ validateProductUrl });
    validateProductUrl.mockResolvedValue({ title: 'x' });
    await expect(service.blockReason('u1', 'link-1')).resolves.toBeNull();
  });

  it('falha aberta: consulta que não responde estoura o timeout e publica', async () => {
    validateProductUrl.mockReturnValue(new Promise(() => undefined));
    const result = service.blockReason('u1', 'link-1');
    await jest.advanceTimersByTimeAsync(4000);
    await expect(result).resolves.toBeNull();
  });

  it('desligado por PRODUCT_CHECK_ENABLED=false não consulta o provider', async () => {
    env.PRODUCT_CHECK_ENABLED = 'false';
    await expect(service.blockReason('u1', 'link-1')).resolves.toBeNull();
    expect(validateProductUrl).not.toHaveBeenCalled();
  });
});
