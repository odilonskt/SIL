import { AFFILIATE_DISCLOSURE } from './template-facts';

const DISCLOSURE_LINE = `(${AFFILIATE_DISCLOSURE})`;
const SEPARATOR = '\n\n';
const ELLIPSIS = '…';
const URL_PATTERN = /https?:\/\/\S+/i;
// Até 4 símbolos (sem letras nem números) colados ao link, depois de um espaço ou do início: "👉 ", "🔗 ", "→ ".
const LINK_MARKER = /(?:^|\s)([^\s\p{L}\p{N}]{1,4})\s+$/u;

export interface ComposePublicationInput {
  /**
   * Corpo renderizado do post. Também aceita um texto que já passou por aqui (assinatura e aviso no fim): a função é
   * idempotente, então o envio pode reaplicá-la sobre o que o composer ou a campanha gravaram.
   */
  text: string;
  /** Assinatura do canal (vazia = sem assinatura). */
  signature?: string;
  /** O post leva link de afiliado: então leva o aviso (BR-PUB-010). Sem link de afiliado o aviso seria falso. */
  affiliate: boolean;
  /** Limite de caracteres do canal para este post (`getChannelCharLimit`, já considerando a imagem). */
  limit: number;
}

export interface ComposedPublication {
  /** Texto final: corpo + aviso + assinatura. É o mesmo que a prévia mostra e o publisher envia (BR-PUB-011). */
  text: string;
  /** O corpo foi encurtado para caber no limite. */
  truncated: boolean;
  /** Falso quando nem cortando todo o corpo cortável o link, o aviso e a assinatura cabem no limite. */
  fits: boolean;
}

/**
 * Monta a mensagem final de um alvo: corpo + aviso de afiliado + assinatura do canal, nessa ordem. Acima do limite,
 * só o corpo é encurtado: a linha do link (e o que vem depois dela), o aviso e a assinatura ficam inteiros. Nunca
 * corta no meio de uma frase sem marcar com reticências, e nunca devolve texto acima do limite sem avisar (`fits`).
 */
export function composePublicationMessage(input: ComposePublicationInput): ComposedPublication {
  const signature = input.signature?.trim() ?? '';
  let body = input.text;

  if (signature && body.endsWith(SEPARATOR + signature)) {
    body = body.slice(0, -(SEPARATOR.length + signature.length));
  }

  // Linha do aviso que vai no fim. Se o texto já termina com ela (em qualquer caixa), o trecho original é
  // reaproveitado como está: reaplicar nunca reescreve um aviso que já estava certo.
  let disclosure = '';
  if (input.affiliate) {
    if (body.toLowerCase().endsWith(SEPARATOR + DISCLOSURE_LINE)) {
      disclosure = body.slice(-DISCLOSURE_LINE.length);
      body = body.slice(0, -(SEPARATOR.length + DISCLOSURE_LINE.length));
    } else if (!body.toLowerCase().includes(AFFILIATE_DISCLOSURE)) {
      // Se o template trouxe o próprio aviso em outro ponto, não duplica.
      disclosure = DISCLOSURE_LINE;
    }
  }

  const tail =
    (disclosure ? SEPARATOR + disclosure : '') + (signature ? SEPARATOR + signature : '');
  if (body.length + tail.length <= input.limit) {
    return { text: body + tail, truncated: false, fits: true };
  }

  const shortened = shrinkBody(body, input.limit - tail.length);
  if (shortened === null) {
    return { text: body + tail, truncated: false, fits: false };
  }
  return { text: shortened + tail, truncated: true, fits: true };
}

/**
 * Encurta o corpo para `budget` caracteres preservando a URL e o marcador curto que a antecede (👉, 🔗...): só o texto
 * antes do link e as linhas depois dele que não couberem são sacrificados. `null` se nem o link cabe.
 */
function shrinkBody(body: string, budget: number): string | null {
  const match = URL_PATTERN.exec(body);
  if (!match) {
    return budget >= 2 ? cutWithEllipsis(body, budget) : null;
  }

  const url = match[0];
  const beforeRaw = body.slice(0, match.index);
  const afterRaw = body.slice(match.index + url.length);

  // Marcador de chamada logo antes do link ("👉 "): vai junto com ele.
  const marker = LINK_MARKER.exec(beforeRaw);
  const beforeMarker = marker
    ? beforeRaw.slice(0, marker.index + marker[0].indexOf(marker[1]))
    : beforeRaw;
  const head = beforeMarker.trimEnd();
  const anchor = marker ? `${marker[1]} ${url}` : url;
  // Mantém a quebra original entre o texto e o link (inclusive linha em branco); sem quebra, um espaço.
  const gap = /\s*$/.exec(beforeMarker)?.[0] ?? '';
  const separator = gap.includes('\n') ? gap.replace(/[^\S\n]+/g, '') : ' ';

  const core = anchor.length <= budget ? anchor : url;
  if (core.length > budget) {
    return null;
  }

  // Depois do link (validade do cupom, por exemplo): fica enquanto couber, em linhas inteiras e na ordem original.
  const [sameLine, ...laterLines] = afterRaw.split('\n');
  let kept = core;
  if (kept.length + sameLine.length <= budget) {
    kept += sameLine;
    for (const line of laterLines) {
      if (kept.length + 1 + line.length > budget) break;
      kept += `\n${line}`;
    }
  }

  const headBudget = budget - kept.length - separator.length;
  if (head.length === 0 || headBudget < 2) {
    return kept;
  }
  return cutWithEllipsis(head, headBudget) + separator + kept;
}

function cutWithEllipsis(text: string, max: number): string {
  if (text.length <= max) return text;
  let cut = text.slice(0, max - ELLIPSIS.length);
  // Não deixa meio par substituto (emoji) nem meia palavra quando dá para recuar sem perder metade do texto.
  const last = cut.charCodeAt(cut.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1);
  const space = cut.search(/\s\S*$/);
  if (space > cut.length / 2) cut = cut.slice(0, space);
  return cut.trimEnd() + ELLIPSIS;
}
