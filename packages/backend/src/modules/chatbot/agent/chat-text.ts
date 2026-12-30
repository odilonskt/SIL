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

// A negação honesta ("o SIL não garante vendas") é o que o prompt pede: ela sai do texto ANTES dos padrões. Só as
// palavras listadas podem ficar entre a negação e o termo; qualquer outra mantém a recusa (falha fechada), e o resto
// da frase continua sendo checado ("não garanto vendas, mas você vai vender" é recusado). A negação também só vale se a
// oração termina nela ("ninguém garante resultados como o SIL" é promessa) e não há outra negação antes ("não há como
// não garantir lucro" também é).
const NOUN = String.raw`(?:vendas?|comiss[aãõo]\p{L}*|lucros?|ganhos?|renda|retorno|resultados?)`;
const NEGATION = String.raw`(?<!\p{L})(?:não|nem|nunca|jamais|ninguém|nada|sem|nenhum[a]?(?!\s+outr)(?:\s+\p{L}+)?)`;
const FIRST_NEGATION = String.raw`(?<!(?<!\p{L})(?:não|nem|nunca|jamais|ninguém|nada|sem)(?!\p{L})[^.!?;,\n]*)`;
const CLAUSE_END = String.raw`(?=[^\S\n]*(?:$|[\n.!?;:…)]|,(?!\s*(?:como|igual|tanto|quanto))))`;
const HELPERS = String.raw`(?:\s+(?:se|te|lhe|posso|podemos|pode|podem|consigo|conseguimos|consegue|significa|representa|(?:há|tem|tenho|temos|existe)\s+como|vou|vamos|dá|para|pra|é|possível|há|existe|tem|damos|dou|oferecemos|oferece|uma|nenhuma|qualquer|a|o))*`;
const DETERMINER = String.raw`(?:(?:a|as|o|os|um|uma|nenhum|nenhuma|qualquer|sua|suas|seu|seus|tipo\s+de|de)\s+)*`;
const NOUN_LIST = String.raw`${DETERMINER}${NOUN}(?:\s*,?\s*(?<!\p{L})(?:nem|ou|e)\s+${DETERMINER}${NOUN})*`;
const DENIALS: readonly RegExp[] = [
  // "não garante vendas", "não posso garantir que você vai vender", "não há garantia de comissão"
  new RegExp(
    String.raw`${FIRST_NEGATION}${NEGATION}${HELPERS}\s+(?:garant\p{L}*|promet\p{L}*)\s+(?:(?:de\s+)?que\s+(?:você\s+)?(?:vai|irá)\s+(?:vender|ganhar|lucrar|faturar)|${NOUN_LIST})${CLAUSE_END}`,
    'giu',
  ),
  // "a comissão não é garantida", "nenhuma venda é garantida"
  new RegExp(
    String.raw`${FIRST_NEGATION}(?:${NOUN_LIST}\s+(?:não|nunca|jamais)|(?<!\p{L})nenhum[a]?\s+${NOUN})\s+(?:(?:é|são|está|estão|será|serão|fica|ficam)\s+)?garantid\p{L}*${CLAUSE_END}`,
    'giu',
  ),
];

export function promisesSalesOrCommission(text: string): boolean {
  const claims = DENIALS.reduce((rest, denial) => rest.replace(denial, ' '), text);
  return PROMISE_PATTERNS.some((pattern) => pattern.test(claims));
}
