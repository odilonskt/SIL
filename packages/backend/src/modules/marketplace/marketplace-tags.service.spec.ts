import { BadRequestException } from '@nestjs/common';
import { Marketplace } from '../../../generated/prisma/client';
import { MarketplaceTagsService } from './marketplace-tags.service';

describe('MarketplaceTagsService', () => {
  const upsert = jest.fn().mockResolvedValue({ id: '1' });
  const encrypt = jest.fn((v: string) => `enc:${v}`);
  const service = new MarketplaceTagsService(
    { marketplaceTag: { upsert } } as never,
    { encrypt } as never,
  );

  beforeEach(() => jest.clearAllMocks());

  it('400 com o nome do campo e sem gravar quando o valor é inválido', () => {
    expect(() =>
      service.upsert('u1', { marketplace: Marketplace.AMAZON, affiliateTag: 'a b' }),
    ).toThrow(new BadRequestException('Campo inválido: tag'));
    expect(upsert).not.toHaveBeenCalled();
  });

  it('grava criptografado o valor normalizado, escopado ao usuário', async () => {
    await service.upsert('u1', { marketplace: Marketplace.AMAZON, affiliateTag: ' meu-20 ' });
    expect(encrypt).toHaveBeenCalledWith('meu-20');
    expect(upsert.mock.calls[0][0].where).toEqual({
      userId_marketplace: { userId: 'u1', marketplace: Marketplace.AMAZON },
    });
  });

  it('listProviders cobre o enum, conta obrigatórios e não expõe valores', () => {
    const list = service.listProviders();
    expect(list).toHaveLength(Object.values(Marketplace).length);
    expect(list.find((p) => p.marketplace === Marketplace.NATURA)?.requiredFieldCount).toBe(3);
    expect(list.find((p) => p.marketplace === Marketplace.LAZADA)).toMatchObject({
      availability: 'coming_soon',
      fields: [],
    });
  });
});
