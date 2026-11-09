import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Marketplace } from '../../../generated/prisma/client';
import { MarketplaceTagsService } from './marketplace-tags.service';

describe('MarketplaceTagsService', () => {
  const upsert = jest.fn().mockResolvedValue({ id: '1' });
  const encrypt = jest.fn((v: string) => `enc:${v}`);
  const findUnique = jest.fn();
  const update = jest.fn().mockResolvedValue({});
  const verifyCredential = jest.fn();
  const service = new MarketplaceTagsService(
    { marketplaceTag: { upsert, findUnique, update } } as never,
    { encrypt, decrypt: (v: string) => v } as never,
    { verifyCredential } as never,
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
    expect(encrypt).toHaveBeenCalledWith('{"tag":"meu-20"}');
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

  describe('testConnection', () => {
    it('404 quando o usuário não configurou o marketplace (busca escopada por userId)', async () => {
      findUnique.mockResolvedValue(null);
      await expect(service.testConnection('u1', Marketplace.NATURA)).rejects.toThrow(
        NotFoundException,
      );
      expect(findUnique.mock.calls[0][0].where).toEqual({
        userId_marketplace: { userId: 'u1', marketplace: Marketplace.NATURA },
      });
    });

    it('sem API para verificar: PENDING, não verificado, nada gravado', async () => {
      findUnique.mockResolvedValue({ affiliateTag: 'meu-20' });
      const r = await service.testConnection('u1', Marketplace.AMAZON);
      expect(r).toMatchObject({ status: 'PENDING', verified: false });
      expect(update).not.toHaveBeenCalled();
    });

    it('Awin válida vira CONNECTED; inválida vira INVALID com motivo curto', async () => {
      findUnique.mockResolvedValue({ affiliateTag: '{}' });
      verifyCredential.mockResolvedValueOnce(true);
      expect(await service.testConnection('u1', Marketplace.NATURA)).toMatchObject({
        status: 'CONNECTED',
        verified: true,
      });
      verifyCredential.mockResolvedValueOnce(false);
      const r = await service.testConnection('u1', Marketplace.NATURA);
      expect(r.status).toBe('INVALID');
      expect(update.mock.calls[1][0].data.lastError).toMatch(/inválido/);
    });

    it('falha do provedor não grava INVALID', async () => {
      findUnique.mockResolvedValue({ affiliateTag: '{}' });
      verifyCredential.mockRejectedValue(new Error('timeout'));
      await expect(service.testConnection('u1', Marketplace.NATURA)).rejects.toThrow(
        BadRequestException,
      );
      expect(update).not.toHaveBeenCalled();
    });
  });

  describe('getDecryptedTag', () => {
    it.each([
      ['formato novo', '{"tag":"meu-20"}'],
      ['valor legado (string crua)', 'meu-20'],
    ])('devolve a string ao provider: %s', async (_n, stored) => {
      findUnique.mockResolvedValue({ affiliateTag: stored });
      expect(await service.getDecryptedTag('u1', Marketplace.AMAZON)).toBe('meu-20');
    });

    it('Awin segue devolvendo o JSON inteiro', async () => {
      const json = '{"apiToken":"a","publisherId":"1","advertiserId":"2"}';
      findUnique.mockResolvedValue({ affiliateTag: json });
      expect(await service.getDecryptedTag('u1', Marketplace.NATURA)).toBe(json);
    });
  });
});
