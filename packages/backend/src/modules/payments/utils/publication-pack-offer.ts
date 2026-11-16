import { PackValidity } from '../../shared/plan-access/publication-pack';

/**
 * Ofertas do pacote de posts extras (#557, BR-PAY-021). O servidor é a única fonte de quantidade, validade e preço:
 * o cliente só escolhe o `id` da oferta. Valores comerciais são do dono; só ele os muda.
 *
 * `priceInMinor: null` = oferta ainda sem preço aprovado: o checkout a recusa ("oferta indisponível"). Quando o dono
 * informar o valor, basta trocar o `null` pelo número em centavos.
 */
export const PUBLICATION_PACK_OFFER_IDS = ['pack_250_12m', 'pack_250_1m'] as const;
export type PublicationPackOfferId = (typeof PUBLICATION_PACK_OFFER_IDS)[number];

export interface PublicationPackOffer {
  id: PublicationPackOfferId;
  /** Posts que o pacote credita. */
  quantity: number;
  /** Validade contada a partir da compra. */
  validity: PackValidity;
  /** Menor unidade da moeda (centavos); `null` = preço não definido pelo dono. */
  priceInMinor: number | null;
  /** Moeda única por ora (ISO 4217 minúsculo). */
  currency: 'brl';
  /** Nome exibido na Checkout Session da Stripe. */
  description: string;
}

export const PUBLICATION_PACK_OFFERS: Readonly<
  Record<PublicationPackOfferId, PublicationPackOffer>
> = {
  // Decisão do dono (2026-11-16): R$ 59,00 por 250 posts válidos por 12 meses.
  pack_250_12m: {
    id: 'pack_250_12m',
    quantity: 250,
    validity: 'months12',
    priceInMinor: 5900,
    currency: 'brl',
    description: 'Pacote de 250 posts extras (validade de 12 meses)',
  },
  // Preço NÃO definido pelo dono: não inventar. Indisponível para compra até ele informar.
  pack_250_1m: {
    id: 'pack_250_1m',
    quantity: 250,
    validity: 'months1',
    priceInMinor: null,
    currency: 'brl',
    description: 'Pacote de 250 posts extras (validade de 1 mês)',
  },
};

export function getPublicationPackOffer(
  id: string | null | undefined,
): PublicationPackOffer | null {
  return (PUBLICATION_PACK_OFFER_IDS as readonly string[]).includes(id ?? '')
    ? PUBLICATION_PACK_OFFERS[id as PublicationPackOfferId]
    : null;
}
