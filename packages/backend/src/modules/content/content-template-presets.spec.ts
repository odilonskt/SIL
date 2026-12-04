import { CHANNEL_CHAR_LIMITS } from './channel-char-limits';
import { CONTENT_TEMPLATE_PRESETS, renderPresetPreview } from './content-template-presets';
import {
  formatBRL,
  placeholdersUsedIn,
  renderTemplate,
  TEMPLATE_VARIABLES,
  templateHasLink,
  validateTemplateVariables,
} from './utils/render-template';
import { buildTemplateFacts, CouponFactsInput } from './utils/template-facts';

// BR-CONT-001: o texto nunca afirma o que o dado oficial não sustenta. Mesma lista do gerador determinístico
// (deterministic-copy.spec.ts), com alguns termos de escassez e prova social a mais.
const FORBIDDEN =
  /recomend|usei|andei|testei|aprovad|corre\b|corra|últim|estoque|limitad|garant|melhor preço|imperd|esgot|milhares|todo mundo|só hoje|%|grátis|gratuit/i;

const PRODUCT = { name: 'Fone X', description: '', price: 80, originalPrice: 100 };
const COUPON: CouponFactsInput = {
  code: 'OFF10',
  kind: 'PERCENT',
  value: 10,
  expiresAt: new Date('2026-12-31T00:00:00Z'),
};
const EXTRA = { link: 'https://l.test/1', marketplace: 'Mercado Livre' };

const preset = (id: string) => {
  const found = CONTENT_TEMPLATE_PRESETS.find((p) => p.id === id);
  if (!found) throw new Error(`preset ${id} não existe`);
  return found;
};
const render = (
  body: string,
  product: { originalPrice: number | null } = PRODUCT,
  coupon: CouponFactsInput | null = null,
) => renderTemplate(body, buildTemplateFacts({ ...PRODUCT, ...product }, { ...EXTRA, coupon }));
const ids = CONTENT_TEMPLATE_PRESETS.map((p) => p.id);

describe('CONTENT_TEMPLATE_PRESETS', () => {
  it('ids únicos, com nome e corpo', () => {
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of CONTENT_TEMPLATE_PRESETS) {
      expect(p.name.trim()).not.toBe('');
      expect(p.body.trim()).not.toBe('');
    }
  });

  it('os presets que afirmavam urgência e depoimento sem dado saíram (BR-CONT-001)', () => {
    expect(ids).not.toContain('urgencia-estoque');
    expect(ids).not.toContain('recomendacao-pessoal');
  });

  it('só usa variáveis do conjunto fechado, nunca {desconto}, e sempre cita {link}', () => {
    for (const { body } of CONTENT_TEMPLATE_PRESETS) {
      expect(() => validateTemplateVariables(body)).not.toThrow();
      const used = placeholdersUsedIn(body);
      expect(used.every((v) => (TEMPLATE_VARIABLES as readonly string[]).includes(v))).toBe(true);
      expect(used).not.toContain('desconto');
      expect(templateHasLink(body)).toBe(true);
    }
  });

  it('é texto puro: os publishers mandam como veio, então markdown apareceria literal', () => {
    for (const { body } of CONTENT_TEMPLATE_PRESETS) {
      expect(body).not.toMatch(/\*\*|~~|__|`/);
    }
  });

  it('nenhum preset afirma depoimento, urgência, escassez ou percentual', () => {
    for (const { id, body } of CONTENT_TEMPLATE_PRESETS) {
      expect({ id, match: body.match(FORBIDDEN)?.[0] }).toEqual({ id, match: undefined });
    }
  });

  it('tem templates de apelo emocional além dos factuais', () => {
    expect(ids).toEqual(
      expect.arrayContaining(['presente-afeto', 'autocuidado', 'curiosidade', 'queda-de-preco']),
    );
  });

  describe('galeria por estilo (#488)', () => {
    it('cada estilo do assistente tem pelo menos 1 modelo', () => {
      const styles = new Set(CONTENT_TEMPLATE_PRESETS.map((p) => p.style));

      expect([...styles].sort()).toEqual(
        ['ACHADINHO', 'CUPOM', 'EMOCIONAL', 'LANCAMENTO', 'OFERTA', 'PREMIUM'].sort(),
      );
    });

    it.each(ids)(
      '%s: a prévia com a oferta de exemplo não deixa variável nem linha vazia',
      (id) => {
        const out = renderPresetPreview(preset(id).body);

        expect(out).not.toMatch(/\{[a-z_]+\}/);
        expect(out).not.toMatch(/:\s*$/m);
        expect(out).toContain('https://exemplo.com/r/abc');
      },
    );

    it.each(ids)(
      '%s: o texto renderizado cabe no menor limite de canal sem cortar link nem aviso',
      (id) => {
        const out = renderPresetPreview(preset(id).body);
        const smallest = Math.min(...Object.values(CHANNEL_CHAR_LIMITS));

        expect(out.length).toBeLessThanOrEqual(smallest);
        if (preset(id).body.includes('(link de afiliado)')) {
          expect(out).toContain('(link de afiliado)');
        }
      },
    );
  });

  // O fato e a variável ficam na MESMA linha: sem o dado, a linha some e o texto continua verdadeiro.
  describe('verdade por construção', () => {
    it.each(ids)(
      '%s sem preço anterior e sem cupom não mostra "antes", "de/por" nem cupom',
      (id) => {
        const out = render(preset(id).body, { originalPrice: null });

        expect(out).not.toMatch(/antes|cupom|válid|vale até|de r\$/i);
        expect(out).toContain(EXTRA.link);
      },
    );

    it.each(ids)('%s com preço anterior MENOR que o atual nunca mostra o preço anterior', (id) => {
      const out = render(preset(id).body, { originalPrice: 60 });

      expect(out).not.toContain(formatBRL(60));
      expect(out).not.toMatch(/antes|de r\$/i);
    });

    it('queda-de-preco com preço anterior maior mostra Antes e Agora com os dois valores reais', () => {
      const out = render(preset('queda-de-preco').body);

      expect(out).toContain(`Antes: ${formatBRL(100)}`);
      expect(out).toContain(`Agora: ${formatBRL(80)}`);
    });

    it('prazo-do-cupom com cupom mostra o código e a validade reais', () => {
      const out = render(preset('prazo-do-cupom').body, PRODUCT, COUPON);

      expect(out).toContain('OFF10');
      expect(out).toContain('31/12/2026');
    });
  });
});

// #488: biblioteca por estilo, variante para o X e prévia com a oferta de exemplo.
describe('biblioteca por estilo (#488)', () => {
  it.each(PRESET_STYLES)('o estilo %s tem pelo menos 1 modelo', (style) => {
    expect(CONTENT_TEMPLATE_PRESETS.filter((p) => p.style === style).length).toBeGreaterThan(0);
  });

  it('GET presets: estilo, corpo e prévia renderizada, sem variável nem linha vazia (BR-CONT-005)', () => {
    const list = presetsWithPreview();
    expect(list).toHaveLength(CONTENT_TEMPLATE_PRESETS.length);
    for (const item of list) {
      const texts = [item.preview, ...Object.values(item.variantPreviews ?? {})];
      for (const text of texts) {
        expect({ id: item.id, text }).toEqual({
          id: item.id,
          text: expect.not.stringMatching(/[{}]/),
        });
        expect(text).toContain('https://exemplo.com/l/abc123');
        // "Cupom : em" e afins: rótulo sem valor.
        expect(text).not.toMatch(/:\s*$|:\s{2,}|\bpor\s*$/m);
      }
    }
  });

  it('as variantes passam nas mesmas regras: variáveis fechadas, {link}, sem afirmação sem dado', () => {
    for (const { id, variants } of CONTENT_TEMPLATE_PRESETS) {
      if (!variants) continue;
      for (const body of Object.values(variants)) {
        expect(() => validateTemplateVariables(body)).not.toThrow();
        expect(templateHasLink(body)).toBe(true);
        expect({ id, match: body.match(FORBIDDEN)?.[0] }).toEqual({ id, match: undefined });
      }
    }
  });

  it('a variante do X cabe em 280 caracteres mesmo com nome longo, link e cupom', () => {
    const longName = 'N'.repeat(100);
    const facts = buildTemplateFacts(
      { name: longName, description: '', price: 1234.56, originalPrice: 2345.67 },
      { link: 'https://l.test/' + 'a'.repeat(30), marketplace: 'Mercado Livre', coupon: COUPON },
    );
    for (const { id, variants } of CONTENT_TEMPLATE_PRESETS) {
      const out = renderTemplate(variants?.X ?? '', facts);
      expect({ id, fits: out.length <= CHANNEL_CHAR_LIMITS.X }).toEqual({ id, fits: true });
    }
  });

  it('todo preset tem variante para o X', () => {
    expect(CONTENT_TEMPLATE_PRESETS.filter((p) => !p.variants?.X)).toEqual([]);
  });
});
