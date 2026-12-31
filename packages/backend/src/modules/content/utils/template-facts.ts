import { formatBRL } from './render-template';
import type { TemplateFacts } from './render-template';

interface ProductFactsInput {
  name: string;
  description: string;
  price: number | null;
  originalPrice: number | null;
}

export interface CouponFactsInput {
  /** Nulo: oferta importada sem código. */
  code: string | null;
  kind: 'PERCENT' | 'FIXED' | 'FREE_SHIPPING' | 'OTHER';
  value: number | null;
  expiresAt: Date;
}

export const AFFILIATE_DISCLOSURE = 'link de afiliado';

// Fonte única dos fatos de template (campanhas, preview). `coupon` deve vir
// já filtrado por validade: sem cupom, as variáveis de cupom ficam ausentes
// (renderTemplate remove a linha inteira, nunca "Cupom : em").
//
// `originalPrice` aqui é o preço anterior CONFERIDO no nosso histórico (`PriceHistoryService.verify`, BR-CONT-013).
// Quem só tem o valor informado pela loja ou digitado no catálogo passa nulo: sem "de" e sem {desconto}.
export function buildTemplateFacts(
  product: ProductFactsInput,
  extra: { link: string; marketplace: string; coupon?: CouponFactsInput | null },
): TemplateFacts {
  const { price, originalPrice } = product;
  const coupon = extra.coupon;
  const facts: TemplateFacts = {
    nome: product.name,
    link: extra.link,
    marketplace: extra.marketplace,
  };
  if (price !== null) facts.preco = formatBRL(price);
  // O preço anterior só é um fato quando é MAIOR que o atual: senão sairia "De R$ 50 por R$ 80" (BR-CONT-001).
  // Sem ele, a linha de "de/por" some do texto, e o resto continua verdadeiro.
  if (price !== null && originalPrice !== null && originalPrice > price) {
    facts.preco_original = formatBRL(originalPrice);
    facts.desconto = `${Math.round((1 - price / originalPrice) * 100)}%`;
  }
  if (coupon) {
    if (coupon.code) facts.cupom = coupon.code;
    facts.validade = coupon.expiresAt.toLocaleDateString('pt-BR', { timeZone: 'UTC' });
  }
  return facts;
}
