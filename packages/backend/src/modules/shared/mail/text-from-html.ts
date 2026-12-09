/**
 * Gera uma parte `text` simples a partir do `html` já montado por `MailService` — nunca
 * omitida (ver spec, "Toda mensagem enviada tem parte texto e Message-ID próprio"). Não tenta
 * ser um conversor completo: só remove tags e decodifica as entidades já usadas pelos
 * templates atuais (`escape()` em `MailService`), o suficiente para um e-mail HTML simples.
 */
export function textFromHtml(html: string): string {
  return html
    .replace(/<head[\s\S]*?<\/head>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<span data-preheader[\s\S]*?<\/span>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|td|tr|table|div|h1)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
