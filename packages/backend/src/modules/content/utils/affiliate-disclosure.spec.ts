import { withAffiliateDisclosure } from './affiliate-disclosure';

describe('withAffiliateDisclosure', () => {
  it('com cupom e sem o aviso no texto: acrescenta numa linha própria', () => {
    expect(withAffiliateDisclosure('Fone X\nCupom AB10', true)).toBe(
      'Fone X\nCupom AB10\n\n(link de afiliado)',
    );
  });

  it('com cupom e o aviso já no texto (qualquer caixa): não duplica', () => {
    const text = 'Fone X\nCupom AB10\n(Link de Afiliado)';
    expect(withAffiliateDisclosure(text, true)).toBe(text);
  });

  it('sem cupom: texto intacto, sem aviso', () => {
    expect(withAffiliateDisclosure('Fone X', false)).toBe('Fone X');
  });
});
