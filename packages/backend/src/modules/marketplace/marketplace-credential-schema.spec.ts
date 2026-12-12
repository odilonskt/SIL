import { Marketplace } from '../../../generated/prisma/client';
import {
  getCredentialSchema,
  hasRemoteVerification,
  normalizeCredential,
} from './marketplace-credential-schema';

describe('marketplace-credential-schema', () => {
  it('cobre todo marketplace do enum', () => {
    for (const m of Object.values(Marketplace)) {
      expect(
        getCredentialSchema(m).fields.length > 0 ||
          getCredentialSchema(m).availability === 'coming_soon',
      ).toBe(true);
    }
  });

  it('plain: aceita ID válido e apara espaços', () => {
    expect(normalizeCredential(Marketplace.AMAZON, '  meu-tag-20 ')).toBe('meu-tag-20');
  });

  it.each(['', 'a b', 'x'.repeat(101), '<script>'])(
    'plain: rejeita %j com o nome do campo',
    (v) => {
      expect(() => normalizeCredential(Marketplace.AMAZON, v)).toThrow('tag');
    },
  );

  it('json: valida os 3 campos Awin e descarta extras', () => {
    const out = normalizeCredential(
      Marketplace.NATURA,
      JSON.stringify({ apiToken: 'abc-123', publisherId: '1', advertiserId: '2', extra: 'x' }),
    );
    expect(JSON.parse(out)).toEqual({ apiToken: 'abc-123', publisherId: '1', advertiserId: '2' });
  });

  it('json: aponta o campo faltante ou fora do padrão', () => {
    expect(() =>
      normalizeCredential(
        Marketplace.NATURA,
        JSON.stringify({ apiToken: 'a', publisherId: 'x1', advertiserId: '2' }),
      ),
    ).toThrow('publisherId');
    expect(() =>
      normalizeCredential(Marketplace.NATURA, '{"apiToken":"a","publisherId":"1"}'),
    ).toThrow('advertiserId');
    expect(() => normalizeCredential(Marketplace.NATURA, 'não é json')).toThrow('affiliateTag');
  });

  it.each([
    [Marketplace.SHOPEE, { appId: '123', secret: 'abc_DEF' }],
    [Marketplace.ALIEXPRESS, { appKey: '1', appSecret: 'xyz' }],
    [Marketplace.EBAY, { clientId: 'App-PRD-1', clientSecret: 'PRD-abc' }],
    [Marketplace.RAKUTEN, { affiliateId: 'a.b.c', applicationId: '99' }],
  ])('%s: chave por usuário em JSON, sem verificação remota', (m, value) => {
    expect(getCredentialSchema(m).format).toBe('json');
    expect(hasRemoteVerification(m)).toBe(false);
    expect(JSON.parse(normalizeCredential(m, JSON.stringify(value)))).toMatchObject(value);
    expect(getCredentialSchema(m).fields.some((f) => f.secret)).toBe(true);
  });

  it('chave própria: rejeita campo faltante ou com caractere inválido', () => {
    expect(() => normalizeCredential(Marketplace.SHOPEE, '{"appId":"1"}')).toThrow('secret');
    expect(() =>
      normalizeCredential(Marketplace.EBAY, '{"clientId":"a b","clientSecret":"x"}'),
    ).toThrow('clientId');
  });

  it('Awin segue com verificação remota', () => {
    expect(hasRemoteVerification(Marketplace.NATURA)).toBe(true);
  });

  it('coming_soon não aceita configuração', () => {
    expect(() => normalizeCredential(Marketplace.LAZADA, 'x')).toThrow('marketplace');
  });

  describe('Mercado Livre (tag + app opcional do próprio usuário)', () => {
    it('tag crua de cliente antigo vira { tag }', () => {
      expect(JSON.parse(normalizeCredential(Marketplace.MERCADO_LIVRE, ' afil-1 '))).toMatchObject({
        tag: 'afil-1',
      });
    });

    it('aceita o app do usuário e descarta campo desconhecido', () => {
      const out = normalizeCredential(
        Marketplace.MERCADO_LIVRE,
        JSON.stringify({ tag: 'afil', clientId: '123', clientSecret: 'abc', x: 'y' }),
      );
      expect(JSON.parse(out)).toEqual({ tag: 'afil', clientId: '123', clientSecret: 'abc' });
    });

    it('recusa sem tag ou com segredo inválido', () => {
      expect(() => normalizeCredential(Marketplace.MERCADO_LIVRE, '{"clientId":"1"}')).toThrow(
        'tag',
      );
      expect(() =>
        normalizeCredential(Marketplace.MERCADO_LIVRE, '{"tag":"a","clientSecret":"a b"}'),
      ).toThrow('clientSecret');
    });
  });
});
