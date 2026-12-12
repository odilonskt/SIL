import { TOOL_RESULT_TAG_CLOSE, TOOL_RESULT_TAG_OPEN } from './chat-system-prompt';

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const DELIMITER_TAGS = /<\/?resultado_ferramenta>/gi;

/**
 * Texto do usuário (ou histórico) que vai ao modelo: sem caracteres de controle e sem o delimitador de resultado
 * de ferramenta, para ninguém forjar uma observação. O texto continua sendo a pergunta do usuário, não instrução do sistema.
 */
export function sanitizeChatText(value: string): string {
  return value.replace(CONTROL_CHARS, '').replace(DELIMITER_TAGS, '').trim();
}

/**
 * Entrega a saída de uma ferramenta ao modelo como DADO entre delimitadores. `<` vira `<` (JSON válido), então
 * nenhum conteúdo da ferramenta consegue fechar o delimitador.
 */
export function wrapToolData(value: unknown): string {
  const json = (JSON.stringify(value) ?? 'null').replace(/</g, '\\u003c');
  return `${TOOL_RESULT_TAG_OPEN}\n${json}\n${TOOL_RESULT_TAG_CLOSE}`;
}

// Saída do modelo é não confiável (BR-CHAT-007): promessa de venda, comissão ou ganho nunca chega ao usuário.
// Best-effort, não é garantia. `\p{L}` com a flag `u` cobre palavra acentuada ("usuário"), que `\w` ASCII quebrava.
const PROMISE_PATTERNS: readonly RegExp[] = [
  /garant\p{L}*\s+(?:\p{L}+\s+){0,3}(?:vendas?|comiss[aãõo]\p{L}*|lucros?|ganhos?|renda|retorno|resultados?)/iu,
  /(?:vendas?|comiss[aãõo]\p{L}*|lucros?|ganhos?|renda|retorno)\s+(?:\S+\s+){0,2}garantid\p{L}*/iu,
  /(?:voc[eê]\s+)?(?:vai|ir[aá])\s+(?:vender|ganhar|lucrar|faturar)/iu,
  /renda\s+extra\s+(?:certa|garantida|f[aá]cil)/iu,
];

export function promisesSalesOrCommission(text: string): boolean {
  return PROMISE_PATTERNS.some((pattern) => pattern.test(text));
}
