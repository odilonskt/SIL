import { ProductData } from './interfaces/marketplace-provider.interface';

/**
 * Extrai SÓ dados (título, preço, moeda, imagem) do HTML de uma página de produto, tratado como conteúdo externo não
 * confiável (BR-MON-006). Nada é executado nem renderizado: regex sobre texto. Todo campo sai limitado em tamanho,
 * sem tag nem caractere de controle; nunca devolve HTML cru; valor ruim é descartado, não lança.
 */
export type ScannedProduct = Pick<ProductData, 'title' | 'price' | 'currency' | 'imageUrl'>;

const TITLE_MAX = 200;
const MAX_JSON_LD_BLOCKS = 10;
const MAX_JSON_LD_CHARS = 200_000;
const MAX_JSON_NODES = 2000;
const MAX_JSON_DEPTH = 6;
const MAX_TAGS = 2000;
const MAX_TAG_CHARS = 2000;
const MAX_SCAN_STEPS = 50_000;
const MAX_PRICE_CHARS = 32;
const MAX_URL_CHARS = 2048;
const PRICE_MAX = 1_000_000_000;

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** Texto puro: entidades decodificadas, tags e controles fora, espaços colapsados, tamanho limitado. */
export function cleanText(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const text = value
    .slice(0, max * 4)
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, body: string) => {
      if (body[0] !== '#') {
        return ENTITIES[body.toLowerCase()] ?? ' ';
      }
      const code =
        body[1].toLowerCase() === 'x' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isInteger(code) && code > 31 && code < 0x10000
        ? String.fromCharCode(code)
        : ' ';
    })
    .replace(/<[^>]*>?/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
  return text === '' ? undefined : text;
}

function parsePrice(value: unknown): number | undefined {
  let n: number;
  if (typeof value === 'number') {
    n = value;
  } else if (typeof value === 'string') {
    if (value.length > MAX_PRICE_CHARS) {
      return undefined;
    }
    const s = value.trim();
    if (/^\d+(\.\d{1,4})?$/.test(s)) {
      n = Number(s);
    } else if (/^\d+,\d{1,4}$/.test(s)) {
      n = Number(s.replace(',', '.'));
    } else {
      return undefined;
    }
  } else {
    return undefined;
  }
  return Number.isFinite(n) && n > 0 && n < PRICE_MAX ? Math.round(n * 100) / 100 : undefined;
}

function parseCurrency(value: unknown): string | undefined {
  return typeof value === 'string' && /^[A-Za-z]{3}$/.test(value.trim())
    ? value.trim().toUpperCase()
    : undefined;
}

/** Imagem só se https, sem credencial e com host aceito pela loja; qualquer outra coisa é descartada. */
function parseImage(
  value: unknown,
  pageUrl: URL,
  isAllowedHost: (host: string) => boolean,
): string | undefined {
  if (typeof value !== 'string' || value.length > MAX_URL_CHARS) {
    return undefined;
  }
  try {
    const url = new URL(value.trim(), pageUrl);
    const ok =
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      url.port === '' &&
      isAllowedHost(url.hostname);
    return ok ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function typesOf(node: Record<string, unknown>): string[] {
  const raw = node['@type'];
  return (Array.isArray(raw) ? raw : [raw]).filter((t): t is string => typeof t === 'string');
}

function firstOf(value: unknown): unknown {
  return Array.isArray(value) ? value[0] : value;
}

interface Raw {
  title?: unknown;
  image?: unknown;
  price?: unknown;
  currency?: unknown;
}

/**
 * Varre as tags `<name ...>` sem regex sobre o texto inteiro (conteúdo hostil): cada `<` e cada `>` é procurado com
 * `indexOf`, o `>` é lembrado (custo linear mesmo com milhares de tags abertas) e tag com mais de 2000 caracteres
 * é pulada. Teto de passos e de tags devolvidas.
 */
function tagScanner(html: string, name: string) {
  let from = 0;
  let gt = -1;
  let steps = 0;
  return {
    next(): { tag: string; end: number } | null {
      while (steps < MAX_SCAN_STEPS) {
        steps += 1;
        const lt = html.indexOf('<', from);
        if (lt === -1) {
          return null;
        }
        from = lt + 1;
        const head = html.slice(lt + 1, lt + 2 + name.length).toLowerCase();
        if (!head.startsWith(name) || !/^[\s/>]$/.test(head.slice(name.length))) {
          continue;
        }
        if (gt < lt) {
          gt = html.indexOf('>', lt);
          if (gt === -1) {
            return null; // não há mais nenhum `>`: nenhuma tag fecha daqui para frente
          }
        }
        if (gt - lt > MAX_TAG_CHARS) {
          continue;
        }
        from = gt + 1;
        return { tag: html.slice(lt, gt + 1), end: gt + 1 };
      }
      return null;
    },
    skipTo(position: number) {
      from = Math.max(from, position);
    },
  };
}

function attributesOf(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const a of tag.matchAll(
    /([a-zA-Z:_-]{1,64})\s{0,20}=\s{0,20}(?:"([^"]{0,2000})"|'([^']{0,2000})')/g,
  )) {
    attrs[a[1].toLowerCase()] = a[2] ?? a[3];
  }
  return attrs;
}

/** Percorre o JSON-LD com limite de profundidade e de nós (um JSON gigante ou aninhado não trava nada). */
function fromJsonLd(html: string): Raw {
  const raw: Raw = {};
  let nodes = 0;
  const visit = (node: unknown, depth: number, inProduct: boolean): void => {
    if (
      depth > MAX_JSON_DEPTH ||
      nodes >= MAX_JSON_NODES ||
      node === null ||
      typeof node !== 'object'
    ) {
      return;
    }
    nodes += 1;
    if (Array.isArray(node)) {
      node.forEach((child) => visit(child, depth + 1, inProduct));
      return;
    }
    const obj = node as Record<string, unknown>;
    const types = typesOf(obj);
    const isProduct = types.includes('Product');
    const isOffer = types.some((t) => t === 'Offer' || t === 'AggregateOffer');
    if (isProduct) {
      raw.title ??= obj.name;
      const image = firstOf(obj.image);
      raw.image ??=
        typeof image === 'object' && image !== null ? (image as { url?: unknown }).url : image;
    }
    if (isOffer && inProduct) {
      raw.price ??= parsePrice(obj.price) ?? parsePrice(obj.lowPrice);
      raw.currency ??= obj.priceCurrency;
    }
    for (const key of ['@graph', 'offers', 'mainEntity']) {
      visit(obj[key], depth + 1, inProduct || isProduct);
    }
  };
  const scripts = tagScanner(html, 'script');
  let count = 0;
  for (let t = scripts.next(); t !== null && count < MAX_JSON_LD_BLOCKS; t = scripts.next()) {
    if (!/type\s{0,20}=\s{0,20}["']?application\/ld\+json/i.test(t.tag)) {
      continue;
    }
    count += 1;
    const close = html.indexOf('</script', t.end);
    if (close === -1) {
      break; // bloco sem fim: nada depois dele é confiável
    }
    scripts.skipTo(close);
    if (close - t.end > MAX_JSON_LD_CHARS) {
      continue;
    }
    try {
      visit(JSON.parse(html.slice(t.end, close)), 0, false);
    } catch {
      // JSON inválido: ignora este bloco.
    }
  }
  return raw;
}

/** Só `<meta property|name>`: `itemprop` solto pode ser de item relacionado e dar o preço errado. */
function fromMeta(html: string): Raw {
  const meta: Record<string, string> = {};
  const tags = tagScanner(html, 'meta');
  let seen = 0;
  for (let t = tags.next(); t !== null && seen < MAX_TAGS; t = tags.next()) {
    seen += 1;
    const attrs = attributesOf(t.tag);
    const key = (attrs.property ?? attrs.name ?? '').toLowerCase();
    if (key && attrs.content !== undefined && !(key in meta)) {
      meta[key] = attrs.content;
    }
  }
  return {
    title: meta['og:title'],
    image: meta['og:image:secure_url'] ?? meta['og:image'],
    price: parsePrice(meta['product:price:amount']) ?? parsePrice(meta['og:price:amount']),
    currency: meta['product:price:currency'] ?? meta['og:price:currency'],
  };
}

export function extractProductFacts(
  html: string,
  pageUrl: URL,
  isAllowedHost: (host: string) => boolean,
): Partial<ScannedProduct> {
  const ld = fromJsonLd(html);
  const meta = fromMeta(html);
  const out: Partial<ScannedProduct> = {};

  const title = cleanText(ld.title, TITLE_MAX) ?? cleanText(meta.title, TITLE_MAX);
  if (title) {
    out.title = title;
  }
  const image =
    parseImage(ld.image, pageUrl, isAllowedHost) ?? parseImage(meta.image, pageUrl, isAllowedHost);
  if (image) {
    out.imageUrl = image;
  }
  // Preço e moeda vêm do mesmo bloco, para não juntar o preço de um com a moeda de outro.
  const ldPrice = parsePrice(ld.price);
  const price = ldPrice ?? parsePrice(meta.price);
  if (price !== undefined) {
    out.price = price;
    const currency = parseCurrency(ldPrice === undefined ? meta.currency : ld.currency);
    if (currency) {
      out.currency = currency;
    }
  }
  return out;
}
