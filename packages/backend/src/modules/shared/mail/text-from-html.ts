/** Limite da entrada: os templates são pequenos; acima disso o excesso é descartado. */
const MAX_HTML_LENGTH = 200_000;

const ENTITIES: ReadonlyMap<string, string> = new Map([
  ['nbsp', ' '],
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['#39', "'"],
]);

/** Tags que quebram linha ao abrir (`<br>`) ou ao fechar (`</p>`, `</li>`...). */
const BREAK_ON_OPEN = new Set(['br']);
const BREAK_ON_CLOSE = new Set(['p', 'td', 'tr', 'table', 'div', 'li']);
/** Tags cujo conteúdo não é texto para o leitor: some junto com a tag. */
const DROP_CONTENT = new Set(['style', 'script']);

function isLetter(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function isNameChar(code: number): boolean {
  return isLetter(code) || (code >= 48 && code <= 57);
}

/** Compara sem `toLowerCase()` na string toda (que pode mudar o tamanho e deslocar índices). */
function startsWithIgnoreCase(s: string, at: number, word: string): boolean {
  if (at + word.length > s.length) return false;
  for (let k = 0; k < word.length; k++) {
    if ((s.charCodeAt(at + k) | 0x20) !== word.charCodeAt(k)) return false;
  }
  return true;
}

/** Posição logo após o `</nome` de fechamento (qualquer caixa), ou -1. */
function findClosingTag(s: string, from: number, name: string): number {
  let at = s.indexOf('</', from);
  while (at !== -1) {
    if (startsWithIgnoreCase(s, at + 2, name)) return at + 2 + name.length;
    at = s.indexOf('</', at + 2);
  }
  return -1;
}

/**
 * Gera uma parte `text` simples a partir do `html` já montado por `MailService` — nunca
 * omitida (ver spec, "Toda mensagem enviada tem parte texto e Message-ID próprio"). Não tenta
 * ser um conversor completo: só remove tags e decodifica as entidades já usadas pelos
 * templates atuais (`escape()` em `MailService`), o suficiente para um e-mail HTML simples.
 *
 * Uma única passada, sem regex sobre a entrada (alertas #1, #6, #7 e #8 do code scanning):
 * tempo linear mesmo com milhares de `<` seguidos; a tag termina no primeiro `>` e o que sobra
 * (`<scr<script>ipt>` vira `ipt>`) é só texto, nunca reinterpretado; cada entidade é decodificada
 * uma vez, na saída (`&amp;lt;` vira `&lt;`, não `<`).
 */
export function textFromHtml(html: string): string {
  const s = html.length > MAX_HTML_LENGTH ? html.slice(0, MAX_HTML_LENGTH) : html;
  const lastGt = s.lastIndexOf('>');
  // Sem fechamento depois de uma posição, não procurar de novo (mantém o tempo linear).
  const noClose = new Set<string>();
  let out = '';
  let i = 0;

  while (i < s.length) {
    const ch = s[i];

    if (ch === '&') {
      // Janela curta: procurar o `;` na string toda seria quadrático com muitos `&`.
      const window = s.slice(i + 1, i + 6);
      const semi = window.indexOf(';');
      const entity = semi !== -1 ? ENTITIES.get(window.slice(0, semi)) : undefined;
      if (entity !== undefined) {
        out += entity;
        i += semi + 2;
      } else {
        out += ch;
        i++;
      }
      continue;
    }

    const next = s.charCodeAt(i + 1);
    const opensTag = ch === '<' && i < lastGt && (isLetter(next) || next === 47 || next === 33);
    if (!opensTag) {
      out += ch;
      i++;
      continue;
    }

    if (startsWithIgnoreCase(s, i, '<!--') && !noClose.has('-->')) {
      const end = s.indexOf('-->', i + 4);
      if (end !== -1) {
        i = end + 3;
        continue;
      }
      noClose.add('-->');
    }

    const gt = s.indexOf('>', i + 1);
    const closing = next === 47;
    let nameEnd = i + (closing ? 2 : 1);
    while (nameEnd < gt && isNameChar(s.charCodeAt(nameEnd))) nameEnd++;
    const name = s.slice(i + (closing ? 2 : 1), nameEnd).toLowerCase();
    i = gt + 1;

    if (closing ? BREAK_ON_CLOSE.has(name) : BREAK_ON_OPEN.has(name)) out += '\n';

    if (!closing && DROP_CONTENT.has(name) && !noClose.has(name)) {
      const end = findClosingTag(s, i, name);
      if (end === -1) {
        noClose.add(name);
      } else {
        const close = s.indexOf('>', end);
        i = close === -1 ? s.length : close + 1;
      }
    }
  }

  const lines: string[] = [];
  let blank = 0;
  for (const line of out.split('\n')) {
    const trimmed = line.trimEnd();
    blank = trimmed === '' ? blank + 1 : 0;
    if (blank <= 1) lines.push(trimmed);
  }
  return lines.join('\n').trim();
}
