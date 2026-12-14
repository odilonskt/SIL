import { CANVAS_BADGE_TEXT_MAX_LENGTH, CANVAS_TEXT_MAX_LENGTH } from '../canvas.constants';
import { resolveTemplateVariables, sanitizeVariableValue } from './resolve-template-variables';

// Caracteres invisíveis por código numérico: crus no código-fonte ficariam ilegíveis na revisão.
const cp = (...codes: number[]): string => String.fromCodePoint(...codes);
const ZWSP = cp(0x200b);
const RLO = cp(0x202e);
const SOFT_HYPHEN = cp(0x00ad);
const BOM = cp(0xfeff);
const ELLIPSIS = cp(0x2026);
const EMOJI = cp(0x1f600);
const LONE_HIGH_SURROGATE = String.fromCharCode(0xd83d);

const doc = (...layers: Array<Record<string, unknown>>) => ({ version: 1, format: 'feed', layers });
const text = (t: string) => ({ id: 't', type: 'text', text: t });
const badge = (t: string) => ({ id: 'b', type: 'price_badge', text: t });
const textsOf = (d: { layers: Array<Record<string, unknown>> }) => d.layers.map((l) => l.text);

describe('resolveTemplateVariables (BR-CANV-005)', () => {
  const values = { titulo: 'Fone Bluetooth', preco: 'R$ 99,90', loja: 'Amazon' };

  it('troca titulo, preco e loja nos textos e no selo', () => {
    const { document, missing } = resolveTemplateVariables(
      doc(text('{{titulo}} na {{loja}}'), badge('{{preco}}')),
      values,
    );
    expect(textsOf(document)).toEqual(['Fone Bluetooth na Amazon', 'R$ 99,90']);
    expect(missing).toEqual([]);
  });

  it('não altera o documento recebido (o modelo nunca guarda o resultado)', () => {
    const original = doc(text('{{titulo}}'));
    const snapshot = JSON.stringify(original);
    const { document } = resolveTemplateVariables(original, values);
    expect(JSON.stringify(original)).toBe(snapshot);
    expect(document).not.toBe(original);
    expect(document.layers).not.toBe(original.layers);
  });

  it('variável desconhecida fica como texto literal e não é "missing"', () => {
    const { document, missing } = resolveTemplateVariables(
      doc(text('{{desconhecida}} {{titulo}}')),
      values,
    );
    expect(textsOf(document)).toEqual(['{{desconhecida}} Fone Bluetooth']);
    expect(missing).toEqual([]);
  });

  it('variável conhecida sem valor fica no texto e vai em missing, sem repetir', () => {
    const { document, missing } = resolveTemplateVariables(
      doc(badge('{{preco}}'), text('{{preco}} e {{preco}}')),
      { titulo: 'X' },
    );
    expect(textsOf(document)).toEqual(['{{preco}}', '{{preco}} e {{preco}}']);
    expect(missing).toEqual(['preco']);
  });

  it('valor vazio conta como sem valor', () => {
    expect(resolveTemplateVariables(doc(text('{{loja}}')), { loja: '' }).missing).toEqual(['loja']);
  });

  it('não expande de novo uma variável que veio dentro do valor', () => {
    const { document } = resolveTemplateVariables(doc(text('{{titulo}}')), {
      titulo: '{{preco}}',
      preco: 'R$ 1,00',
    });
    expect(textsOf(document)).toEqual(['{{preco}}']);
  });

  it('só mexe em text e price_badge: image e logo passam como vieram', () => {
    const image = { id: 'i', type: 'image', uploadId: '00000000-0000-4000-8000-000000000001' };
    const { document } = resolveTemplateVariables(doc(image, text('{{titulo}}')), values);
    expect(document.layers[0]).toBe(image);
  });

  it('texto longo: só o título é encurtado (com reticências), o preço nunca é cortado', () => {
    const { document, tooLong } = resolveTemplateVariables(doc(badge('{{titulo}} {{preco}}')), {
      titulo: 'a'.repeat(60),
      preco: 'R$ 1.299,90',
    });
    const out = document.layers[0].text as string;
    expect(tooLong).toEqual([]);
    expect(Array.from(out)).toHaveLength(CANVAS_BADGE_TEXT_MAX_LENGTH);
    expect(out.endsWith(' R$ 1.299,90')).toBe(true);
    expect(out).toContain(ELLIPSIS);
  });

  it('título maior que o limite do texto (280) também é encurtado até caber', () => {
    const out = resolveTemplateVariables(doc(text('{{titulo}}')), { titulo: 'a'.repeat(500) })
      .document.layers[0].text as string;
    expect(Array.from(out)).toHaveLength(CANVAS_TEXT_MAX_LENGTH);
    expect(out.endsWith(ELLIPSIS)).toBe(true);
  });

  it('com o título repetido, o excesso é dividido entre as ocorrências e o texto cabe', () => {
    const out = resolveTemplateVariables(doc(text('{{titulo}} | {{titulo}}')), {
      titulo: 'b'.repeat(200),
    }).document.layers[0].text as string;
    expect(Array.from(out).length).toBeLessThanOrEqual(CANVAS_TEXT_MAX_LENGTH);
  });

  it('o corte não parte emoji ao meio', () => {
    const out = resolveTemplateVariables(doc(badge('{{titulo}}')), { titulo: EMOJI.repeat(60) })
      .document.layers[0].text as string;
    expect(Array.from(out)).toHaveLength(CANVAS_BADGE_TEXT_MAX_LENGTH);
    expect(out).toBe(EMOJI.repeat(CANVAS_BADGE_TEXT_MAX_LENGTH - 1) + ELLIPSIS);
  });

  it('se o título não absorve o excesso (preço e loja já passam do limite), vai em tooLong e nada é cortado', () => {
    const fixed = 'x'.repeat(CANVAS_BADGE_TEXT_MAX_LENGTH);
    const { document, tooLong } = resolveTemplateVariables(
      doc(badge(`${fixed} {{titulo}} {{preco}}`)),
      { titulo: 'Fone', preco: 'R$ 9,90' },
    );
    expect(tooLong).toEqual(['b']);
    expect(document.layers[0].text).toBe(`${fixed} {{titulo}} {{preco}}`);
  });

  it('texto sem variável não é alterado nem cortado', () => {
    const exact = 'b'.repeat(CANVAS_TEXT_MAX_LENGTH + 20);
    const { document } = resolveTemplateVariables(doc(text(exact)), values);
    expect(textsOf(document)).toEqual([exact]);
  });
});

describe('sanitizeVariableValue', () => {
  it('troca quebra de linha, tab e controles por espaço e junta espaços', () => {
    expect(sanitizeVariableValue('Fone\n\tBluetooth\r\n  Pro')).toBe('Fone Bluetooth Pro');
  });

  it('remove zero-width, bidi, soft hyphen e BOM', () => {
    const dirty = `a${ZWSP}b${RLO}c${SOFT_HYPHEN}d${BOM}e`;
    expect(sanitizeVariableValue(dirty)).toBe('a b c d e');
  });

  it('remove surrogate solto, mas mantém emoji válido', () => {
    expect(sanitizeVariableValue(`ok${LONE_HIGH_SURROGATE} fim ${EMOJI}`)).toBe(`ok fim ${EMOJI}`);
  });

  it('só espaços ou controles vira vazio', () => {
    expect(sanitizeVariableValue(` ${ZWSP}\n `)).toBe('');
  });
});
