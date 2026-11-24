import { createHash } from 'node:crypto';

/**
 * Identidade de uma oferta: extrai URLs de um texto e as normaliza para que o mesmo produto, vindo com rastreadores
 * diferentes, gere o mesmo hash. Pura. O texto de entrada é de terceiros (grupo de WhatsApp, página): só as URLs
 * saem daqui; nada do restante é guardado (docs/LGPD_MONITOR.md).
 */
const URL_PATTERN = /https?:\/\/[^\s<>"'`]+/gi;
const TRAILING_PUNCTUATION = /[).,;:!?\]}»”’*_~]+$/;
const MAX_URL_LENGTH = 2048;

/** Parâmetros que só rastreiam a origem do clique: não identificam o produto e variam a cada compartilhamento. */
const TRACKING_PARAM_PREFIXES = ['utm_'];
const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'gbraid',
  'wbraid',
  'msclkid',
  'igshid',
  'mc_cid',
  'mc_eid',
  'ref',
  'ref_',
  'tag',
  'smid',
  'spm',
  'scm',
  'af_id',
  'aff_id',
  'aff_sub',
  'sub_id',
  'src',
]);

/** URLs `http(s)` de um texto, sem pontuação colada, sem repetição, limitadas em tamanho e quantidade. */
export function extractUrls(text: string, max: number): string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(URL_PATTERN)) {
    const candidate = match[0].replace(TRAILING_PUNCTUATION, '');
    if (candidate.length === 0 || candidate.length > MAX_URL_LENGTH) {
      continue;
    }
    found.add(candidate);
    if (found.size >= max) {
      break;
    }
  }
  return [...found];
}

/**
 * Forma canônica da URL: host em minúsculas, sem fragmento, sem rastreadores, parâmetros em ordem, sem barra final.
 * `null` se não for uma URL http(s) válida.
 */
export function normalizeOfferUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return null;
  }
  url.hash = '';
  url.username = '';
  url.password = '';
  const kept = [...url.searchParams.entries()]
    .filter(([key]) => !isTrackingParam(key))
    .sort(([a], [b]) => a.localeCompare(b));
  url.search = '';
  for (const [key, value] of kept) {
    url.searchParams.append(key, value);
  }
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
  return `${url.protocol}//${url.host.toLowerCase()}${path}${url.search}`;
}

function isTrackingParam(key: string): boolean {
  const lower = key.toLowerCase();
  return TRACKING_PARAMS.has(lower) || TRACKING_PARAM_PREFIXES.some((p) => lower.startsWith(p));
}

/** Hash estável da oferta (URL normalizada). `null` quando a URL não é válida. */
export function offerDedupeHash(raw: string): string | null {
  const normalized = normalizeOfferUrl(raw);
  return normalized === null ? null : createHash('sha256').update(normalized).digest('hex');
}

/** Já saiu (ou está na fila) uma oferta igual dentro da janela de dedupe? */
export function isDuplicateWithin(
  lastSeenAt: Date | null,
  now: Date,
  dedupeHours: number,
): boolean {
  return lastSeenAt !== null && now.getTime() - lastSeenAt.getTime() < dedupeHours * 3_600_000;
}
