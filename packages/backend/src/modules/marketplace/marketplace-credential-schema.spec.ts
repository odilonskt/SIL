import { Marketplace } from '../../../generated/prisma/client';
import { getCredentialSchema, normalizeCredential } from './marketplace-credential-schema';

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

  it('coming_soon não aceita configuração', () => {
    expect(() => normalizeCredential(Marketplace.LAZADA, 'x')).toThrow('marketplace');
  });
});
