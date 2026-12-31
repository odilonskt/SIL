// Texto que chega pela API (escrito por um modelo) só pode levar o link de afiliado do próprio dono: uma instrução
// escondida na descrição de um produto não consegue pôr outro endereço no canal (BR-API-WRITE).

// O que Telegram e Discord transformam em link: endereço com esquema, domínio solto ("bit.ly/x", também em outro
// alfabeto ou com símbolo antes do ponto), IPv4 solto e @menção de canal ou bot.
const LINK_LIKE =
  /(?:[a-z][a-z0-9+.-]*:\/\/\S+|(?:[\p{L}\p{M}\p{N}\p{So}_-]+\.)+\p{L}[\p{L}\p{M}]+(?:[/?#:]\S*)?|(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.]*\d)(?:[/?#:]\S*)?|(?<![\p{L}\p{N}])@[a-z0-9_]{3,})/giu;
// Pontuação e marcação que encostam no fim do endereço.
const TRAILING = /[.,;:!?)\]}>'"*_~|»”]+$/;

export function hasForeignLink(message: string, allowed: readonly string[]): boolean {
  // Pontos "parecidos", caracteres invisíveis e escapes de markdown não podem esconder um domínio nem uma menção.
  const normalized = message.normalize('NFKC').replace(/[。｡]/g, '.');
  // Invisível removido (junta o domínio) e trocado por espaço (separa a menção): o canal recebe o texto original.
  const visible = ['', ' '].map((gap) =>
    normalized.replace(/\p{Default_Ignorable_Code_Point}/gu, gap),
  );
  // Como veio (texto puro) e sem as barras de escape (o que o markdown do Discord mostra e linka).
  const variants = visible.flatMap((text) => [text, text.replace(/\\(?=[\p{P}\p{S}])/gu, '')]);
  return variants.some((text) =>
    (text.match(LINK_LIKE) ?? []).some(
      (found) => !allowed.includes(found) && !allowed.includes(found.replace(TRAILING, '')),
    ),
  );
}
