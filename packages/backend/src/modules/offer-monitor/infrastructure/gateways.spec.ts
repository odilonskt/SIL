import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  NotImplementedException,
} from '@nestjs/common';
import { PublishHeldError } from '../domain/monitor.ports';
import { AffiliateLinksGateway } from './affiliate-links.gateway';
import { ProviderOfferFactsGateway } from './provider-offer-facts.gateway';
import { ProviderStoreLinkFilter } from './provider-store-link.filter';
import { SalesPostOfferPublisher } from './sales-post-offer.publisher';

const registry = (
  overrides: Partial<{ detect: (u: URL) => string | null; resolve: () => unknown }> = {},
) => ({
  detect: (url: URL) =>
    url.hostname === 'shopee.com.br'
      ? 'SHOPEE'
      : url.hostname === 'www.amazon.com.br'
        ? 'AMAZON'
        : null,
  resolve: () => ({
    validateProductUrl: async () => ({
      title: 'Fone',
      price: 70,
      originalPrice: 100,
      currency: 'BRL',
      imageUrl: 'https://img/1.jpg',
    }),
  }),
  ...overrides,
});

describe('ProviderStoreLinkFilter', () => {
  const filter = new ProviderStoreLinkFilter(registry() as never);

  it('aceita loja reconhecida e encurtador conhecido; barra o resto', () => {
    expect(filter.isCandidate('https://shopee.com.br/p-i.1.2')).toBe(true);
    expect(filter.isCandidate('https://amzn.to/abc')).toBe(true);
    expect(filter.isCandidate('https://youtube.com/watch?v=1')).toBe(false);
    expect(filter.isCandidate('lixo')).toBe(false);
  });
});

describe('ProviderOfferFactsGateway (dados só da API oficial do provider)', () => {
  const shortLinks = { resolve: jest.fn() };
  const tags = { getDecryptedTag: jest.fn().mockResolvedValue(null) };
  const build = (reg = registry()) =>
    new ProviderOfferFactsGateway(
      reg as never,
      shortLinks as never,
      tags as never,
      {
        verify: (_: unknown, data: unknown) => Promise.resolve(data),
      } as never,
    );

  it('loja reconhecida: devolve os dados oficiais e a URL do produto', async () => {
    expect(await build().lookup('https://shopee.com.br/p-i.1.2', 'u1')).toEqual({
      ok: true,
      productUrl: 'https://shopee.com.br/p-i.1.2',
      facts: {
        marketplace: 'SHOPEE',
        title: 'Fone',
        price: 70,
        originalPrice: 100,
        verifiedOriginalPrice: 100,
        currency: 'BRL',
        imageUrl: 'https://img/1.jpg',
      },
    });
  });

  it('link encurtado: resolve, detecta a loja e usa a URL FINAL', async () => {
    shortLinks.resolve.mockResolvedValue('https://shopee.com.br/p-i.1.2');
    const result = await build().lookup('https://shope.ee/abc', 'u1');
    expect(result).toMatchObject({ ok: true, productUrl: 'https://shopee.com.br/p-i.1.2' });
  });

  it('encurtador que não leva a uma loja, ou domínio desconhecido: UNSUPPORTED_STORE', async () => {
    shortLinks.resolve.mockResolvedValue(null);
    expect(await build().lookup('https://shope.ee/x', 'u1')).toEqual({
      ok: false,
      reason: 'UNSUPPORTED_STORE',
    });
    expect(await build().lookup('https://site-qualquer.com/p', 'u1')).toEqual({
      ok: false,
      reason: 'UNSUPPORTED_STORE',
    });
  });

  it('URL inválida: INVALID_URL', async () => {
    expect(await build().lookup('lixo', 'u1')).toEqual({ ok: false, reason: 'INVALID_URL' });
  });

  it('loja reconhecida mas sem consulta oficial (Amazon sem credencial, Awin): PRODUCT_UNAVAILABLE, nunca raspa', async () => {
    const reg = registry({
      resolve: () => ({
        validateProductUrl: async () => {
          throw new NotImplementedException('requer PA-API');
        },
      }),
    });
    expect(await build(reg).lookup('https://www.amazon.com.br/dp/B0X', 'u1')).toEqual({
      ok: false,
      reason: 'PRODUCT_UNAVAILABLE',
    });
  });

  it('qualquer erro do provider (produto inexistente, timeout) vira PRODUCT_UNAVAILABLE', async () => {
    const reg = registry({
      resolve: () => ({
        validateProductUrl: async () => {
          throw new Error('timeout');
        },
      }),
    });
    expect(await build(reg).lookup('https://shopee.com.br/p-i.1.2', 'u1')).toEqual({
      ok: false,
      reason: 'PRODUCT_UNAVAILABLE',
    });
  });
});

describe('AffiliateLinksGateway', () => {
  const build = (create: jest.Mock) => new AffiliateLinksGateway({ create } as never);

  it('devolve id e link curto do caminho oficial, com a tag do usuário', async () => {
    const create = jest.fn().mockResolvedValue({ id: 'al1', shortUrl: 'https://sil.app/r/al1' });
    expect(await build(create).create('u1', 'SHOPEE', 'https://shopee.com.br/p')).toEqual({
      ok: true,
      affiliateLinkId: 'al1',
      shortUrl: 'https://sil.app/r/al1',
    });
    expect(create).toHaveBeenCalledWith('u1', {
      marketplace: 'SHOPEE',
      productUrl: 'https://shopee.com.br/p',
    });
  });

  it('cota do plano: PLAN_LIMIT; sem tag ou sem integração: NO_AFFILIATE_LINK; erro inesperado sobe', async () => {
    expect(
      await build(jest.fn().mockRejectedValue(new ForbiddenException())).create('u', 'S', 'x'),
    ).toEqual({ ok: false, reason: 'PLAN_LIMIT' });
    expect(
      await build(jest.fn().mockRejectedValue(new BadRequestException())).create('u', 'S', 'x'),
    ).toEqual({ ok: false, reason: 'NO_AFFILIATE_LINK' });
    expect(
      await build(jest.fn().mockRejectedValue(new NotImplementedException())).create('u', 'S', 'x'),
    ).toEqual({ ok: false, reason: 'NO_AFFILIATE_LINK' });
    await expect(
      build(jest.fn().mockRejectedValue(new Error('banco'))).create('u', 'S', 'x'),
    ).rejects.toThrow('banco');
  });
});

describe('SalesPostOfferPublisher (fluxo normal de posts)', () => {
  const post = {
    destinationConnectionId: 'c1',
    text: 'oferta',
    imageUrl: 'https://img/1.jpg',
    affiliateLinkId: 'al1',
  };

  it('cria o post só para o destino do monitor, com o link de afiliado', async () => {
    const create = jest.fn().mockResolvedValue({ id: 'sp1' });
    expect(await new SalesPostOfferPublisher({ create } as never).publish('u1', post)).toEqual({
      salesPostId: 'sp1',
    });
    expect(create).toHaveBeenCalledWith('u1', {
      message: 'oferta',
      imageUrl: 'https://img/1.jpg',
      affiliateLinkId: 'al1',
      connectionIds: ['c1'],
    });
  });

  it('429 (ritmo do canal) vira "adiar"; qualquer outro erro sobe como falha', async () => {
    const held = new SalesPostOfferPublisher({
      create: jest.fn().mockRejectedValue(new HttpException('cadência', 429)),
    } as never);
    await expect(held.publish('u1', post)).rejects.toBeInstanceOf(PublishHeldError);
    const forbidden = new SalesPostOfferPublisher({
      create: jest.fn().mockRejectedValue(new ForbiddenException()),
    } as never);
    await expect(forbidden.publish('u1', post)).rejects.toBeInstanceOf(ForbiddenException);
  });
});
