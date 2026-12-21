import { sanitizeChatText } from '../agent/chat-text';

// Invisíveis que escondem ordem ou fecham delimitador: zero-width, soft hyphen, marcas e controles bidi, letra árabe
// (U+061C), word joiner, BOM, seletores de variação (U+FE00-FE0F, U+E0100-E01EF) e caracteres de tag (U+E0000-E007F,
// pares substitutos: por isso a flag `u`).
const INVISIBLE =
  /[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFE00-\uFE0F\uFEFF\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}]/gu;

/** Teto de caracteres do título de produto que vai ao modelo (BR-CHAT-015). */
export const TOOL_TITLE_MAX_CHARS = 120;

/**
 * Texto de terceiro (título de marketplace, nome de categoria) que entra na observação: DADO, nunca instrução.
 * Invisíveis saem antes do `sanitizeChatText`, para `<\u200B/resultado_ferramenta>` não escapar do filtro do delimitador.
 * Depois colapsa espaços e quebras e corta por ponto de código (sem partir um par substituto).
 */
export function cleanExternalText(value: unknown, maxChars: number): string {
  if (typeof value !== 'string') return '';
  const text = sanitizeChatText(value.replace(INVISIBLE, '')).replace(/\s+/g, ' ').trim();
  return Array.from(text).slice(0, maxChars).join('').trim();
}

/** `https` e nada mais (sem `javascript:`, `data:`, `http:`); URL com credencial ou longa demais cai fora. */
export function toHttpsUrl(value: unknown, maxChars = 500): string | undefined {
  if (typeof value !== 'string' || value.length === 0 || value.length > maxChars) return undefined;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.username || url.password) return undefined;
    return url.href.length <= maxChars ? url.href : undefined;
  } catch {
    return undefined;
  }
}

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** "R$ 1.234,50": formatado no servidor; o cliente só exibe. */
export function formatBrl(value: number): string {
  return BRL.format(value).replace(/\u00A0/g, ' ');
}
