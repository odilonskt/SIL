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
}

/**
 * Troca `{{titulo}}`, `{{preco}}` e `{{loja}}` nas camadas `text` e `price_badge` (BR-CANV-005).
 * Função pura: devolve um documento novo e nunca altera o recebido (o modelo não é gravado com o resultado).
 * Variável desconhecida (`{{desconhecida}}`) fica como texto literal. Variável conhecida sem valor também fica,
 * e vai em `missing` para o chamador recusar em vez de gravar `{{preco}}` numa arte.
 * O texto final é cortado no limite da camada (280 no texto, 40 no selo) com reticências.
 */
export function resolveTemplateVariables<T extends DocumentLike>(
  document: T,
  values: TemplateVariableValues,
): ResolvedTemplate<T> {
  const missing = new Set<TemplateVariable>();
  const layers = document.layers.map((layer) => {
    const isTextual = layer.type === 'text' || layer.type === 'price_badge';
    if (!isTextual || typeof layer.text !== 'string') return layer;

    let changed = false;
    const replaced = layer.text.replace(VARIABLE_PATTERN, (match, key: TemplateVariable) => {
      const value = values[key];
      if (value === undefined || value === '') {
        missing.add(key);
        return match;
      }
      changed = true;
      return value;
    });
    if (!changed) return layer;
    const max =
      layer.type === 'price_badge' ? CANVAS_BADGE_TEXT_MAX_LENGTH : CANVAS_TEXT_MAX_LENGTH;
    return { ...layer, text: truncate(replaced, max) };
  });
  return { document: { ...document, layers }, missing: [...missing] };
}
