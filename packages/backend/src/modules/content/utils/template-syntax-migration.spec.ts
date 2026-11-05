import { translateTemplateBody, usesUnsupportedVariable } from './template-syntax-migration';
import { validateTemplateVariables } from './render-template';

// Bodies REAIS que estavam em produção em content-template-presets.ts antes
// da migração (não apenas fixtures inventadas) — a prova de que a tradução
// funciona pra texto de verdade, não só pra casos de laboratório.
const PRODUCTION_OLD_PRESET_BODIES = [
  '🔥 {{productName}} com {{discountPercent}} de desconto!\n\nDe {{originalPrice}} por apenas {{price}}\n\n{{productDescription}}\n\n👉 {{link}}',
  '{{productName}} — {{price}}\n\n{{productDescription}}\n\nLink: {{link}}',
  '⚡ Corre que é por tempo limitado!\n\n{{productName}} de {{originalPrice}} por {{price}} ({{discountPercent}} OFF)\n\n{{productDescription}}\n\n🔗 {{link}}',
  'Andei usando e recomendo: {{productName}}.\n\n{{productDescription}}\n\nPor {{price}} vale muito a pena 👇\n{{link}}',
  '🎟️ Cupom {{couponCode}}: {{couponDiscount}} em {{marketplace}}\n\nVálido até {{couponExpires}}\n\n👉 {{link}}\n\n(link de afiliado)',
];

describe('usesUnsupportedVariable', () => {
  it('detecta {{productDescription}} (sem par no conjunto novo)', () => {
    expect(usesUnsupportedVariable(PRODUCTION_OLD_PRESET_BODIES[0])).toBe(true);
  });

  it('detecta {{couponDiscount}} (sem par no conjunto novo)', () => {
    expect(usesUnsupportedVariable(PRODUCTION_OLD_PRESET_BODIES[4])).toBe(true);
  });

  it('não acusa um body já 100% traduzível', () => {
    expect(usesUnsupportedVariable('{{productName}} — {{price}}\nLink: {{link}}')).toBe(false);
  });
});

describe('translateTemplateBody', () => {
  it('traduz todas as 8 variáveis com par pra sintaxe nova', () => {
    const out = translateTemplateBody(
      '{{productName}} {{price}} {{originalPrice}} {{discountPercent}} {{link}} {{marketplace}} {{couponCode}} {{couponExpires}}',
    );
    expect(out).toBe(
      '{nome} {preco} {preco_original} {desconto} {link} {marketplace} {cupom} {validade}',
    );
  });

  it('aceita espaço interno da sintaxe antiga ({{ couponCode }})', () => {
    expect(translateTemplateBody('a {{ couponCode }} b')).toBe('a {cupom} b');
  });

  it('deixa {{productDescription}}/{{couponDiscount}} intactas (sem par)', () => {
    const out = translateTemplateBody('{{productName}}: {{productDescription}}');
    expect(out).toContain('{{productDescription}}');
    expect(out).toContain('{nome}');
  });

  it('não mexe em texto sem placeholder', () => {
    expect(translateTemplateBody('texto plano, sem variável')).toBe('texto plano, sem variável');
  });

  describe('contra os 5 presets reais de produção', () => {
    it('todos os 5 presets reais usam alguma variável sem par (script real nunca os converte sozinho)', () => {
      expect(PRODUCTION_OLD_PRESET_BODIES.every(usesUnsupportedVariable)).toBe(true);
    });

    it('o preset "oferta-com-desconto" traduzido só falha a validação por causa de productDescription', () => {
      const translated = translateTemplateBody(PRODUCTION_OLD_PRESET_BODIES[0]);
      expect(translated).toContain('{nome}');
      expect(translated).toContain('{preco}');
      expect(translated).toContain('{preco_original}');
      expect(translated).toContain('{desconto}');
      expect(translated).toContain('{link}');
      expect(translated).toContain('{{productDescription}}');
      expect(() => validateTemplateVariables(translated)).toThrow(/productDescription/);
    });

    it('o preset "cupom" traduzido só falha a validação por causa de couponDiscount', () => {
      const translated = translateTemplateBody(PRODUCTION_OLD_PRESET_BODIES[4]);
      expect(translated).toContain('{cupom}');
      expect(translated).toContain('{marketplace}');
      expect(translated).toContain('{validade}');
      expect(translated).toContain('{link}');
      expect(translated).toContain('{{couponDiscount}}');
      expect(() => validateTemplateVariables(translated)).toThrow(/couponDiscount/);
    });
  });
});
