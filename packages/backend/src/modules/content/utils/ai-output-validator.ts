// Validação de "sem fato inventado" (design.md D4 da change
// gerar-copy-ia-por-canal-e-idioma): todo número, moeda e porcentagem do
// texto gerado precisa existir nos fatos do produto (preço, preço original e
// o desconto percentual CALCULADO a partir dos dois — matemática sobre dado
// verificado, não um fato novo); a única URL aceita é o link de afiliado do
// sistema; o texto não pode ter markdown nem entidades HTML/tags.
//
// Responsabilidade única (SRP): só valida uma string de saída contra um
// conjunto de fatos — não sabe nada de IA, Prisma ou canal.

export interface GeneratedTextFacts {
  price: number | null;
  originalPrice: number | null;
  /** Link de afiliado gerado pelo sistema — única URL aceita no texto. */
  affiliateLink: string;
}

export type ValidationFailureReason =
  'markdown_or_entity' | 'unauthorized_link' | 'invented_value' | 'over_char_limit';

export interface ValidationResult {
  valid: boolean;
  reason?: ValidationFailureReason;
}

const MARKDOWN_RE = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|^#{1,6}\s|\[[^\]]*\]\([^)]*\))/m;
const HTML_RE = /&[a-zA-Z]+;|&#\d+;|<\/?[a-zA-Z][^>]*>/;

// O separador (. ou ,) só faz parte do número se for seguido de dígito —
// evita engolir pontuação de frase (ex.: a vírgula depois de "R$ 89,90,").
const CURRENCY_RE = /(?:R\$|\$)\s?\d+(?:[.,]\d+)*/g;
const PERCENT_RE = /\d+(?:[.,]\d+)*\s?%/g;
const NUMBER_RE = /\d+(?:[.,]\d+)*/g;
const URL_RE = /https?:\/\/[^\s)]+/gi;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Valores numéricos aceitos no texto: preço, preço original, e o desconto
 * percentual derivado deles (arredondado) — nunca um valor novo inventado.
 */
export function buildAllowedNumbers(facts: GeneratedTextFacts): number[] {
  const allowed: number[] = [];
  if (facts.price !== null) allowed.push(round2(facts.price));
  if (facts.originalPrice !== null) allowed.push(round2(facts.originalPrice));
  if (facts.price !== null && facts.originalPrice !== null && facts.originalPrice > 0) {
    const pct = Math.round(((facts.originalPrice - facts.price) / facts.originalPrice) * 100);
    if (pct > 0) allowed.push(pct);
  }
  return allowed;
}

function normalizeNumber(raw: string): number {
  let cleaned = raw.replace(/[^\d.,]/g, '');
  if (cleaned.includes(',') && cleaned.includes('.')) {
    // pt-BR: "." separador de milhar, "," decimal.
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes(',')) {
    cleaned = cleaned.replace(',', '.');
  }
  return Number(cleaned);
}

// Tolerância de FORMATAÇÃO (ex.: arredondamento de centavos/percentual), não
// de valor: nunca aceita um valor realmente diferente do fato.
function matchesAllowed(value: number, allowed: number[]): boolean {
  if (Number.isNaN(value)) return false;
  return allowed.some((a) => Math.abs(a - value) <= Math.max(0.02, Math.abs(a) * 0.01));
}

export function validateGeneratedText(text: string, facts: GeneratedTextFacts): ValidationResult {
  if (MARKDOWN_RE.test(text) || HTML_RE.test(text)) {
    return { valid: false, reason: 'markdown_or_entity' };
  }

  const urls = text.match(URL_RE) ?? [];
  for (const rawUrl of urls) {
    const url = rawUrl.replace(/[.,;:!?)]+$/, '');
    if (url !== facts.affiliateLink) {
      return { valid: false, reason: 'unauthorized_link' };
    }
  }

  const allowed = buildAllowedNumbers(facts);
  let remaining = text.replace(URL_RE, ' ');

  const currencyTokens = remaining.match(CURRENCY_RE) ?? [];
  for (const token of currencyTokens) {
    if (!matchesAllowed(normalizeNumber(token), allowed)) {
      return { valid: false, reason: 'invented_value' };
    }
  }
  remaining = remaining.replace(CURRENCY_RE, ' ');

  const percentTokens = remaining.match(PERCENT_RE) ?? [];
  for (const token of percentTokens) {
    if (!matchesAllowed(normalizeNumber(token), allowed)) {
      return { valid: false, reason: 'invented_value' };
    }
  }
  remaining = remaining.replace(PERCENT_RE, ' ');

  const numberTokens = remaining.match(NUMBER_RE) ?? [];
  for (const token of numberTokens) {
    if (!matchesAllowed(normalizeNumber(token), allowed)) {
      return { valid: false, reason: 'invented_value' };
    }
  }

  return { valid: true };
}

export function exceedsCharLimit(text: string, limit: number): boolean {
  return text.length > limit;
}
