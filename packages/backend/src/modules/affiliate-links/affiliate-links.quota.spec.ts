import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { AffiliateLinksService } from './affiliate-links.service';

describe('AffiliateLinksService.create: cota atômica (#63)', () => {
  const dto = { marketplace: 'AMAZON', productUrl: 'https://amazon.com/dp/X' } as never;
  let prisma: {
    $executeRaw: jest.Mock;
    $transaction: jest.Mock;
    affiliateLink: { create: jest.Mock };
    product: { findUnique: jest.Mock };
    auditLog: { create: jest.Mock };
  };
  let planAccess: { assertCanGenerateAffiliateLink: jest.Mock };
  let provider: { generateAffiliateLink: jest.Mock };
  let service: AffiliateLinksService;

  beforeEach(() => {
    prisma = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      $transaction: jest.fn((cb: (tx: unknown) => unknown) => cb(prisma)),
      affiliateLink: {
        create: jest.fn().mockResolvedValue({ id: 'l1', generatedUrl: 'https://g' }),
      },
      auditLog: { create: jest.fn() },
      product: { findUnique: jest.fn().mockResolvedValue({ id: 'p1' }) },
    };
    planAccess = { assertCanGenerateAffiliateLink: jest.fn().mockResolvedValue(undefined) };
    provider = {
      generateAffiliateLink: jest.fn().mockResolvedValue({ generatedUrl: 'https://g' }),
    };
    service = new AffiliateLinksService(
      prisma as never,
      {
        resolve: () => provider,
        marketplaceFor: (_url: string, chosen?: string) => chosen,
      } as never,
      { get: jest.fn((_k: string, d?: unknown) => d) } as never,
      planAccess as never,
      { getDecryptedTag: jest.fn().mockResolvedValue('tag') } as never,
      {} as never,
    );
  });

  const order = (mock: jest.Mock, n = 0) => mock.mock.invocationCallOrder[n];

  it('productId inexistente: 404 antes de chamar o provedor (#927)', async () => {
    prisma.product.findUnique.mockResolvedValue(null);
    await expect(
      service.create('user-1', { ...(dto as object), productId: 'x' } as never),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(provider.generateAffiliateLink).not.toHaveBeenCalled();
  });

  it('URL http (ex.: bot do Telegram): 400 antes do provedor e nada é gravado', async () => {
    await expect(
      service.create('user-1', {
        marketplace: 'AMAZON',
        productUrl: 'http://www.amazon.com.br/dp/B000123456',
      } as never),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(provider.generateAffiliateLink).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('checa antes do provedor e recontagem sob trava própria, na transação do create', async () => {
    await service.create('user-1', dto);

    const check = planAccess.assertCanGenerateAffiliateLink;
    expect(check).toHaveBeenCalledTimes(2);
    expect(check).toHaveBeenNthCalledWith(1, 'user-1');
    expect(check).toHaveBeenNthCalledWith(2, 'user-1', prisma);
    expect(order(check, 0)).toBeLessThan(order(provider.generateAffiliateLink));
    expect(order(provider.generateAffiliateLink)).toBeLessThan(order(prisma.$executeRaw));
    expect(order(prisma.$executeRaw)).toBeLessThan(order(check, 1));
    expect(order(check, 1)).toBeLessThan(order(prisma.affiliateLink.create));
  });

  it('a trava não cobre a chamada de rede ao provedor', async () => {
    await service.create('user-1', dto);

    expect(order(provider.generateAffiliateLink)).toBeLessThan(order(prisma.$transaction));
  });

  it('no limite, o provedor nem é chamado', async () => {
    planAccess.assertCanGenerateAffiliateLink.mockRejectedValueOnce(
      new ForbiddenException('limite'),
    );

    await expect(service.create('user-1', dto)).rejects.toThrow(ForbiddenException);

    expect(provider.generateAffiliateLink).not.toHaveBeenCalled();
  });

  it('recusa na recontagem (corrida) não grava link', async () => {
    planAccess.assertCanGenerateAffiliateLink
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new ForbiddenException('limite'));

    await expect(service.create('user-1', dto)).rejects.toThrow(ForbiddenException);

    expect(prisma.affiliateLink.create).not.toHaveBeenCalled();
  });
});
