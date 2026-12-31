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
// `desconto` (issue #194) representaria um desconto VERIFICADO do produto —
// conceito da issue #184, ainda não implementada. Enquanto #184 não existir,
// não há fonte de verdade pra "desconto verificado": a chave fica sempre
// ausente de propósito (nunca calculada a partir de price/originalPrice,
// que seria um desconto não verificado), e toda linha com {desconto} some
// do texto renderizado. Não remover este comentário ao implementar #184 sem
// also revisar esta decisão.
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
  }
  if (coupon) {
    if (coupon.code) facts.cupom = coupon.code;
    facts.validade = coupon.expiresAt.toLocaleDateString('pt-BR', { timeZone: 'UTC' });
  }
  return facts;
}
