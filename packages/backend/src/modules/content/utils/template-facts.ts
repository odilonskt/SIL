import { discountPercent } from '../../campaigns/utils/score-offer';
import { formatBRL } from './render-template';

interface ProductFactsInput {
  name: string;
  description: string;
  price: number | null;
  originalPrice: number | null;
}

export interface CouponFactsInput {
  code: string;
  kind: 'PERCENT' | 'FIXED' | 'FREE_SHIPPING';
  value: number | null;
  expiresAt: Date;
}

export const AFFILIATE_DISCLOSURE = 'link de afiliado';

export function formatCouponDiscount(kind: CouponFactsInput['kind'], value: number | null): string {
  if (kind === 'FREE_SHIPPING') return 'Frete grátis';
  if (value === null) return '';
  return kind === 'PERCENT' ? `${value}%` : formatBRL(value);
}

// Fonte única dos fatos de template (campanhas e cupons). `coupon` deve vir
// já filtrado por validade: sem cupom, as variáveis ficam vazias.
export function buildTemplateFacts(
  product: ProductFactsInput,
  extra: { link: string; marketplace: string; coupon?: CouponFactsInput | null },
): Record<string, string> {
  const { price, originalPrice } = product;
  const hasBoth = price !== null && originalPrice !== null;
  const coupon = extra.coupon;
  return {
    productName: product.name,
    productDescription: product.description,
    link: extra.link,
    price: price !== null ? formatBRL(price) : '',
    originalPrice: originalPrice !== null ? formatBRL(originalPrice) : '',
    discountPercent: hasBoth
      ? `${Math.round(discountPercent({ price, originalPrice, avgRating: null, reviewCount: 0 }))}%`
      : '',
    marketplace: extra.marketplace,
    couponCode: coupon?.code ?? '',
    couponDiscount: coupon ? formatCouponDiscount(coupon.kind, coupon.value) : '',
    couponExpires: coupon ? coupon.expiresAt.toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '',
  };
}
