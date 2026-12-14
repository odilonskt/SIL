import { CANVAS_BADGE_TEXT_MAX_LENGTH, CANVAS_TEXT_MAX_LENGTH } from '../canvas.constants';

/** Variáveis do canvas (BR-CANV-005). São outro sistema que as `{x}` dos templates de texto (BR-CONT-004). */
export type TemplateVariable = 'titulo' | 'preco' | 'loja';
export type TemplateVariableValues = Partial<Record<TemplateVariable, string>>;

const VARIABLE_PATTERN = /\{\{(titulo|preco|loja)\}\}/g;
const ELLIPSIS = String.fromCodePoint(0x2026);

// O que a regra canvasPlainText recusa (docs/CANVAS_CONTRATO.md): controles e DEL, C1, soft hyphen, zero-width,
// separadores de linha e parágrafo, controles bidi e invisíveis, BOM. Escritos como código numérico de propósito:
// um caractere invisível ou bidi cru no código-fonte é ilegível na revisão e dispara alerta de "Trojan Source".
// O documento final ainda passa por parseCanvasDocument, que é a barreira de verdade.
const FORBIDDEN_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x0000, 0x001f],
  [0x007f, 0x009f],
  [0x00ad, 0x00ad],
  [0x200b, 0x200f],
  [0x2028, 0x202e],
  [0x2060, 0x206f],
  [0xfeff, 0xfeff],
];
const hex = (code: number): string => `\\u{${code.toString(16)}}`;
const FORBIDDEN_CHARS = new RegExp(
  `[${FORBIDDEN_RANGES.map(([from, to]) => `${hex(from)}-${hex(to)}`).join('')}]`,
  'gu',
);
// Metade de par surrogate sem a outra (o jsonb do Postgres recusa). Sem a flag `u`, que os trataria como um par só.
const unitRange = (from: number, to: number): string =>
  `${String.fromCharCode(from)}-${String.fromCharCode(to)}`;
const HIGH = unitRange(0xd800, 0xdbff);
const LOW = unitRange(0xdc00, 0xdfff);
const LONE_SURROGATES = new RegExp(`[${HIGH}](?![${LOW}])|(?<![${HIGH}])[${LOW}]`, 'g');

/** Texto de produto vira uma linha de texto puro; vazio depois da limpeza = sem valor. */
export function sanitizeVariableValue(raw: string): string {
  return raw.replace(LONE_SURROGATES, '').replace(FORBIDDEN_CHARS, ' ').replace(/\s+/g, ' ').trim();
}

function truncate(text: string, max: number): string {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  return chars.slice(0, max - 1).join('') + ELLIPSIS;
}

interface LayerLike {
  type?: unknown;
  text?: unknown;
  [key: string]: unknown;
}

interface DocumentLike {
  layers: LayerLike[];
  [key: string]: unknown;
}

export interface ResolvedTemplate<T extends DocumentLike> {
  document: T;
  /** Variáveis conhecidas que aparecem no documento e não têm valor: nada foi trocado por elas. */
  missing: TemplateVariable[];
  /** Ids das camadas cujo texto não cabe no limite mesmo encurtando o título: nada foi cortado nelas. */
  tooLong: string[];
}

function expand(text: string, values: TemplateVariableValues, titulo: string | undefined): string {
  return text.replace(VARIABLE_PATTERN, (match, key: TemplateVariable) => {
    if (key === 'titulo' && titulo !== undefined) return titulo;
    const value = values[key];
    return value === undefined || value === '' ? match : value;
  });
}

/**
 * Troca `{{titulo}}`, `{{preco}}` e `{{loja}}` nas camadas `text` e `price_badge` (BR-CANV-005).
 * Função pura: devolve um documento novo e nunca altera o recebido (o modelo não é gravado com o resultado).
 * Variável desconhecida (`{{desconhecida}}`) fica como texto literal. Variável conhecida sem valor também fica,
 * e vai em `missing` para o chamador recusar em vez de gravar `{{preco}}` numa arte.
 * Se o texto passa do limite da camada (280 no texto, 40 no selo), só o TÍTULO é encurtado (com reticências): o preço
 * e a loja nunca são cortados. Se o título não absorve o excesso, a camada vai em `tooLong` e fica sem troca.
 */
export function resolveTemplateVariables<T extends DocumentLike>(
  document: T,
  values: TemplateVariableValues,
): ResolvedTemplate<T> {
  const missing = new Set<TemplateVariable>();
  const tooLong: string[] = [];
  const layers = document.layers.map((layer) => {
    const isTextual = layer.type === 'text' || layer.type === 'price_badge';
    if (!isTextual || typeof layer.text !== 'string') return layer;

    const source = layer.text;
    let changed = false;
    for (const match of source.matchAll(VARIABLE_PATTERN)) {
      const value = values[match[1] as TemplateVariable];
      if (value === undefined || value === '') missing.add(match[1] as TemplateVariable);
      else changed = true;
    }
    if (!changed) return layer;

    const max =
      layer.type === 'price_badge' ? CANVAS_BADGE_TEXT_MAX_LENGTH : CANVAS_TEXT_MAX_LENGTH;
    let text = expand(source, values, undefined);
    const overflow = Array.from(text).length - max;
    if (overflow > 0) {
      const titulo = values.titulo;
      const uses = titulo ? (source.match(/\{\{titulo\}\}/g) ?? []).length : 0;
      const tituloLength = titulo ? Array.from(titulo).length : 0;
      const cut = uses > 0 ? Math.ceil(overflow / uses) : 0;
      // Precisa sobrar o bastante do título para valer a pena (pelo menos 1 caractere + reticências).
      if (!titulo || cut === 0 || tituloLength - cut < 2) {
        if (typeof layer.id === 'string') tooLong.push(layer.id);
        return layer;
      }
      text = expand(source, values, truncate(titulo, tituloLength - cut));
    }
    return { ...layer, text };
  });
  return { document: { ...document, layers }, missing: [...missing], tooLong };
}
