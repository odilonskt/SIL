import { CouponProviderKey } from '../../../../generated/prisma/client';

/** Oferta normalizada. Só o que o provedor informou: nada é calculado nem completado. */
export interface ProviderCoupon {
  externalId: string;
  /** Anunciante dono da oferta, no programa do provedor. */
  advertiserId: string;
  storeName: string | null;
  title: string;
  description: string | null;
  terms: string | null;
  code: string | null;
  /** Página da oferta na loja, sem o rastreio da conta que importou. */
  url: string;
  startsAt: Date;
  expiresAt: Date;
}

export interface CouponPage {
  coupons: ProviderCoupon[];
  /** Itens recebidos na página, descartados inclusive. */
  received: number;
  hasMore: boolean;
}

/** Mensagem segura para log e tela: nunca leva token nem corpo da resposta. */
export class CouponProviderError extends Error {}

export interface CouponProviderAdapter {
  readonly key: CouponProviderKey;
  authenticate(credential: string): Promise<boolean>;
  fetchCoupons(credential: string, page: number): Promise<CouponPage>;
  /** `null` = descartado: incompleto, inseguro ou não pode ser repassado. */
  normalizeCoupon(raw: unknown): ProviderCoupon | null;
  getRateLimitInfo(): { callsPerMinute: number };
}
