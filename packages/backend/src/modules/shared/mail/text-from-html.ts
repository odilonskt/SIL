/**
 * Gera a parte `text` do e-mail a partir do `html` montado por `MailService` (nunca omitida: ver spec "Toda mensagem
 * enviada tem parte texto e Message-ID próprio"). Conversor de UMA passada, sem regex sobre o HTML (#810): cada
 * caractere é lido no máximo uma vez (os `indexOf` só avançam), então o custo é linear mesmo em entrada hostil.
 *
 * Etapas: (1) tags e o conteúdo de `<style>`/`<script>` saem; tag sem `>` final descarta o resto; (2) `<br>`, fim de
 * bloco e `<li>` viram quebra de linha/marcador; `<a href>` vira `texto (url)`; (3) as entidades são decodificadas
 * UMA vez, por último, de modo que `&amp;lt;` vira `&lt;` (texto) e nunca `<`, e o que foi decodificado não é
 * reprocessado como marcação.
 */
export const MAX_HTML_CHARS = 500_000;

const BLOCK_END = new Set([
  'p',
  'div',
  'tr',
  'table',
  'ul',
  'ol',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
]);
const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decodeEntities(text: string): string {
  // Cada alternativa tem tamanho limitado e a regex não tem repetição aninhada: custo linear.
  return text.replace(
    /&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([a-zA-Z]{2,6}));/g,
    (whole, dec, hex, name) => {
      if (name !== undefined) {
        return NAMED[name.toLowerCase()] ?? whole;
      }
      const code = dec !== undefined ? Number(dec) : parseInt(hex, 16);
      const invalid = code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff);
      return invalid ? whole : String.fromCodePoint(code);
    },
  );
}

/** Valor do atributo `href` de uma tag já isolada (`<a ... href="x">`); só http(s). */
function hrefOf(tag: string): string {
  const at = tag.replace(/[A-Z]+/g, (m) => m.toLowerCase()).indexOf('href=');
  if (at === -1) {
    return '';
  }
  const quote = tag[at + 5];
  const start = quote === '"' || quote === "'" ? at + 6 : at + 5;
  const end = quote === '"' || quote === "'" ? tag.indexOf(quote, start) : tag.search(/[\s>]/);
  const value = tag.slice(start, end === -1 ? undefined : end);
  return /^https?:\/\//i.test(value) ? value : '';
}

export function textFromHtml(html: string): string {
  if (typeof html !== 'string' || html.length === 0) {
    return '';
  }
  const source = html.length > MAX_HTML_CHARS ? html.slice(0, MAX_HTML_CHARS) : html;
  // Só ASCII: `toLowerCase()` completo pode mudar o comprimento (ex.: 'İ') e desalinhar os índices.
  const lower = source.replace(/[A-Z]+/g, (m) => m.toLowerCase());
  const out: string[] = [];
  let linkText = '';
  let href = '';
  let i = 0;

  const push = (piece: string) => {
    out.push(piece);
    if (href) {
      linkText += piece;
    }
  };

  while (i < source.length) {
    const lt = source.indexOf('<', i);
    if (lt === -1) {
      push(source.slice(i));
      break;
    }
    if (lt > i) {
      push(source.slice(i, lt));
    }
    const next = source[lt + 1] ?? '';
    if (!/[a-zA-Z/!?]/.test(next)) {
      push('<'); // `<` solto (ex.: "a < b"), não abre tag
      i = lt + 1;
      continue;
    }
    const gt = source.indexOf('>', lt + 1);
    if (gt === -1) {
      break; // tag sem fechar: descarta o resto em vez de vazá-lo
    }
    const tag = source.slice(lt, gt + 1);
    const closing = next === '/';
    const nameStart = lt + (closing ? 2 : 1);
    let nameEnd = nameStart;
    while (nameEnd < gt && /[a-z0-9]/.test(lower[nameEnd]!)) {
      nameEnd += 1;
    }
    const name = lower.slice(nameStart, nameEnd);
    i = gt + 1;

    // <head> e o preheader escondido (`data-preheader`) só existem no HTML: não entram na parte texto.
    const skip =
      !closing &&
      (name === 'style' ||
        name === 'script' ||
        name === 'head' ||
        (name === 'span' && tag.includes('data-preheader')));
    if (skip) {
      const close = lower.indexOf(`</${name}`, i);
      if (close === -1) {
        break; // `<style` sem fechar: o resto é conteúdo de estilo/script
      }
      const closeEnd = source.indexOf('>', close);
      i = closeEnd === -1 ? source.length : closeEnd + 1;
    } else if (name === 'br') {
      push('\n');
    } else if (name === 'li' && !closing) {
      push('\n- ');
    } else if (closing && name === 'a') {
      if (href && linkText.trim() !== href) {
        out.push(` (${href})`);
      }
      href = '';
      linkText = '';
    } else if (!closing && name === 'a') {
      href = hrefOf(tag);
      linkText = '';
    } else if (closing && BLOCK_END.has(name)) {
      push('\n');
    } else if (closing && name === 'td') {
      push(' ');
    }
  }

  const lines = decodeEntities(out.join(''))
    .split('\n')
    .map((line) => line.trimEnd());
  const kept: string[] = [];
  for (const line of lines) {
    if (line === '' && kept.length > 0 && kept[kept.length - 1] === '') {
      continue; // no máximo uma linha em branco seguida
    }
    kept.push(line);
  }
  return kept.join('\n').trim();
}
