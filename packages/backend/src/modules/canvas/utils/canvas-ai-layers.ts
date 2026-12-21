import {
  CANVAS_AI_MAX_LAYERS,
  CANVAS_FORMATS,
  CANVAS_DOCUMENT_VERSION,
  CanvasFormat,
} from '../canvas.constants';

/**
 * Converte a saída bruta da IA em um documento candidato (BR-CANV-006/008). Só monta; quem decide se vale é
 * `parseCanvasDocument` (mesmo DTO do documento). Regras que ficam aqui, antes do DTO:
 *  - só `text` e `price_badge` (a IA nunca cria `image`/`logo` nem referencia `uploadId`/`url`);
 *  - nenhuma propriedade fora da lista do tipo (uma `url` inventada reprova, não é descartada em silêncio);
 *  - `id`, `rotation`, `opacity`, `zIndex` e `aiGenerated: true` são do servidor, o que o modelo disser é ignorado
 *    só nesses campos (e eles nem são permitidos na entrada);
 *  - texto sem link, sem preço ou desconto escritos à mão e sem variável desconhecida: preço só por `{{preco}}`.
 * Devolve `null` quando a saída não serve (o chamador conta como tentativa reprovada).
 */
const COMMON_KEYS = [
  'type',
  'x',
  'y',
  'width',
  'height',
  'text',
  'fontFamily',
  'fontSize',
] as const;
const ALLOWED_KEYS: Readonly<Record<string, ReadonlySet<string>>> = {
  text: new Set([...COMMON_KEYS, 'color', 'align']),
  price_badge: new Set([...COMMON_KEYS, 'backgroundColor', 'textColor']),
};

// Qualquer `nome.dominio` (2 a 24 letras no fim), não só uma lista de sufixos: "ofertas.shop" e "loja.store" também.
const URL_LIKE = /(?:https?:\/\/|www\.|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,24}\b)/i;
// "R$ 10", "BRL 99", "US$ 5", "€ 9", "10,90", "50%", "30 reais": valor e desconto vêm do produto, nunca do modelo.
const HAND_WRITTEN_VALUE =
  /R\$|US\$|\$\s*\d|\d\s*\$|[€£¥]|\b(?:BRL|USD|EUR)\b|\d+[.,]\d{1,2}\b|\d\s*%|%\s*\d|\breais\b/i;
// "OFF" em maiúsculas é desconto ("20 OFF"); a palavra comum "off" em minúsculas fica liberada.
const OFF_DISCOUNT = /\bOFF\b/;
const UNKNOWN_VARIABLE = /\{\{(?!(?:titulo|preco|loja)\}\})/;

export function isSafeAiText(text: string): boolean {
  return (
    !URL_LIKE.test(text) &&
    !HAND_WRITTEN_VALUE.test(text) &&
    !OFF_DISCOUNT.test(text) &&
    !UNKNOWN_VARIABLE.test(text)
  );
}

function extractJson(raw: string): unknown {
  // O modelo às vezes embrulha em ```json ... ```; só isso é tolerado.
  const body = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

export function buildDocumentFromAiOutput(
  raw: string,
  format: CanvasFormat,
): Record<string, unknown> | null {
  const parsed = extractJson(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const incoming = (parsed as { layers?: unknown }).layers;
  if (!Array.isArray(incoming) || incoming.length === 0 || incoming.length > CANVAS_AI_MAX_LAYERS) {
    return null;
  }
  if (Object.keys(parsed).some((k) => k !== 'layers')) return null;

  const layers: Array<Record<string, unknown>> = [];
  for (const [index, item] of incoming.entries()) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    const layer = item as Record<string, unknown>;
    // hasOwn: "constructor" e "toString" existem em todo objeto e não podem passar por tipo válido.
    const allowed =
      typeof layer.type === 'string' && Object.hasOwn(ALLOWED_KEYS, layer.type)
        ? ALLOWED_KEYS[layer.type]
        : undefined;
    if (!allowed) return null;
    if (Object.keys(layer).some((key) => !allowed.has(key))) return null;
    if (typeof layer.text !== 'string' || !isSafeAiText(layer.text)) return null;
    layers.push({
      ...layer,
      id: `ia-${index + 1}`,
      rotation: 0,
      opacity: 1,
      zIndex: index,
      aiGenerated: true,
    });
  }

  const { width, height } = CANVAS_FORMATS[format];
  return { version: CANVAS_DOCUMENT_VERSION, format, width, height, layers };
}
