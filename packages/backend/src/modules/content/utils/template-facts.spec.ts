import { renderTemplate, templateUsesCoupon } from './render-template';
import { buildTemplateFacts } from './template-facts';

const product = { name: 'P', description: 'd', price: 80, originalPrice: 100 };
const coupon = {
  code: 'OFF10',
  kind: 'PERCENT' as const,
  value: 10,
  expiresAt: new Date('2026-07-01T00:00:00Z'),
};
const extra = { link: 'L', marketplace: 'AMAZON' };

describe('buildTemplateFacts', () => {
  it('mantem as variaveis existentes (nome, preco, preco_original, link, marketplace)', () => {
    const f = buildTemplateFacts(product, extra);
    expect(f).toMatchObject({ nome: 'P', link: 'L', marketplace: 'AMAZON' });
    expect(f.preco).toContain('80');
    expect(f.preco_original).toContain('100');
  });

  // O `originalPrice` que chega aqui já foi conferido no histórico (BR-CONT-013).
  it('com preço anterior conferido preenche o percentual; sem ele, não há {desconto}', () => {
    expect(buildTemplateFacts({ ...product, price: 80, originalPrice: 100 }, extra).desconto).toBe(
      '20%',
    );
    expect(buildTemplateFacts({ ...product, originalPrice: null }, extra).desconto).toBeUndefined();
  });

  it('cupom valido preenche cupom e validade', () => {
    const f = buildTemplateFacts(product, { ...extra, coupon });
    expect(f).toMatchObject({ cupom: 'OFF10', validade: '01/07/2026' });
  });

  it('sem cupom as variaveis de cupom ficam ausentes (nao vazias)', () => {
    const f = buildTemplateFacts(product, { ...extra, coupon: null });
    expect(f.cupom).toBeUndefined();
    expect(f.validade).toBeUndefined();
  });

  it('produto sem preco/preco_original: chaves ficam ausentes', () => {
    const f = buildTemplateFacts({ ...product, price: null, originalPrice: null }, extra);
    expect(f.preco).toBeUndefined();
    expect(f.preco_original).toBeUndefined();
  });

  // BR-CONT-001: "De R$ 50 por R$ 80" é afirmação falsa. O preço anterior só vale quando é maior que o atual.
  describe('preco_original só quando é maior que o preço', () => {
    it.each([
      ['maior que o preço', 100, true],
      ['igual ao preço', 80, false],
      ['menor que o preço', 50, false],
    ])('preço anterior %s -> preenchido: %s', (_nome, originalPrice, preenchido) => {
      const f = buildTemplateFacts({ ...product, originalPrice }, extra);
      expect(f.preco_original !== undefined).toBe(preenchido);
    });

    it('sem preço atual, o preço anterior sozinho não é preenchido', () => {
      const f = buildTemplateFacts({ ...product, price: null, originalPrice: 100 }, extra);
      expect(f.preco_original).toBeUndefined();
    });
  });

  it('preset cupom renderiza e traz o aviso de link de afiliado', () => {
    const body =
      '🎟️ Cupom {cupom} em {marketplace}\n\nVálido até {validade}\n\n👉 {link}\n\n(link de afiliado)';
    const out = renderTemplate(body, buildTemplateFacts(product, { ...extra, coupon }));
    expect(out).toContain('OFF10');
    expect(out).toContain('link de afiliado');
  });
});

describe('templateUsesCoupon', () => {
  it.each([
    ['{cupom}', true],
    ['a {validade}', true],
    ['{nome} {preco}', false],
    ['cupom', false],
  ])('%s -> %s', (body, expected) => {
    expect(templateUsesCoupon(body)).toBe(expected);
  });
});
