import { OfferFacts } from './monitor.types';

/**
 * Corpo do post gerado pelo monitor. Só o texto base: o aviso de link de afiliado (BR-PUB-010), a assinatura do canal
 * e o limite de caracteres são acrescentados por `PublicationMessageService` no envio, para o monitor não duplicar
 * essa regra. Pura, e determinística: os mesmos dados dão sempre o mesmo texto.
 */
const TITLE_MAX = 150;

function formatMoney(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency }).format(value);
  } catch {
    // Código de moeda desconhecido: número simples, sem símbolo inventado.
    return `${currency} ${value.toFixed(2)}`;
  }
}

function truncateTitle(title: string): string {
  const clean = title.replace(/\s+/g, ' ').trim();
  return clean.length > TITLE_MAX ? `${clean.slice(0, TITLE_MAX - 1).trimEnd()}…` : clean;
}

export function composeOfferText(facts: OfferFacts, link: string): string {
  const lines = [truncateTitle(facts.title)];
  const currency = facts.currency ?? 'BRL';
  if (facts.price !== undefined && facts.price > 0) {
    const price = `Por ${formatMoney(facts.price, currency)}`;
    const reference = facts.verifiedOriginalPrice;
    const original =
      reference !== undefined && reference > facts.price
        ? ` (de ${formatMoney(reference, currency)}, -${Math.round((1 - facts.price / reference) * 100)}%)`
        : '';
    lines.push(`${price}${original}`);
  }
  lines.push(link);
  return lines.join('\n');
}
