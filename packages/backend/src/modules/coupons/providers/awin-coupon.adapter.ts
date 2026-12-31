import { Injectable } from '@nestjs/common';
import { AwinLinkBuilderService } from '../../marketplace/awin/awin-link-builder.service';
import { fetchWithTimeout } from '../../shared/http/fetch-with-timeout';
import {
  CouponPage,
  CouponProviderAdapter,
  CouponProviderError,
  ProviderCoupon,
} from './coupon-provider.adapter';

export const AWIN_PAGE_SIZE = 200;

// O código vai para o texto publicado: sem espaço, ponto ou barra, para nunca virar link.
const SAFE_CODE = /^[\p{L}\p{N}_%$#!+*=-]{1,64}$/u;

type Raw = Record<string, unknown>;

const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);

function text(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  return (
    v
      .replace(/[\p{Cc}\s]+/gu, ' ')
      .trim()
      .slice(0, max) || null
  );
}

// A doc manda `YYYY-MM-DDT00:00:00.000` em UTC, sem sufixo.
function utcDate(v: unknown): Date | null {
  if (typeof v !== 'string') return null;
  const date = new Date(/(Z|[+-]\d{2}:?\d{2})$/i.test(v) ? v : `${v}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function httpsUrl(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 2048) return null;
  try {
    const url = new URL(v);
    return url.protocol === 'https:' && !url.username && !url.password ? url.toString() : null;
  } catch {
    return null;
  }
}

// O tipo de `attributable` não é documentado: só a ausência ou um "não" explícito liberam.
const flagged = (v: unknown) => ![undefined, null, false, 'false', 0].includes(v as never);

/**
 * Offers API da Awin (help.awin.com/apidocs/promotions.md): `POST /publisher/{id}/promotions`, 20 chamadas/min.
 * O envelope da resposta não está na documentação: aceita lista pura ou `{ data: [] }` e falha no resto.
 */
@Injectable()
export class AwinCouponAdapter implements CouponProviderAdapter {
  readonly key = 'AWIN' as const;

  constructor(private readonly awin: AwinLinkBuilderService) {}

  getRateLimitInfo() {
    return { callsPerMinute: 20 };
  }

  authenticate(credential: string): Promise<boolean> {
    return this.awin.verifyCredential(credential);
  }

  async fetchCoupons(credential: string, page: number): Promise<CouponPage> {
    const { apiToken, publisherId } = this.parseCredential(credential);
    const response = await fetchWithTimeout(
      `https://api.awin.com/publisher/${publisherId}/promotions`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filters: { membership: 'joined', status: 'active', type: 'all' },
          pagination: { page, pageSize: AWIN_PAGE_SIZE },
        }),
      },
    );
    if (response.status === 401 || response.status === 403) {
      throw new CouponProviderError('A Awin recusou o token ou a conta de publisher');
    }
    if (response.status === 429) {
      throw new CouponProviderError('Limite de chamadas da Awin atingido (20 por minuto)');
    }
    if (!response.ok) throw new CouponProviderError(`A Awin respondeu ${response.status}`);

    const body: unknown = await response.json().catch(() => null);
    const items = Array.isArray(body) ? body : isObject(body) ? body.data : null;
    // Tratar um formato desconhecido como lista vazia removeria o catálogo inteiro.
    if (!Array.isArray(items)) {
      throw new CouponProviderError('A Awin respondeu num formato não reconhecido');
    }
    return {
      coupons: items.flatMap((item) => this.normalizeCoupon(item) ?? []),
      received: items.length,
      hasMore: items.length >= AWIN_PAGE_SIZE,
    };
  }

  normalizeCoupon(raw: unknown): ProviderCoupon | null {
    if (!isObject(raw) || (raw.type !== 'promotion' && raw.type !== 'voucher')) return null;
    const advertiser = isObject(raw.advertiser) ? raw.advertiser : {};
    if (advertiser.joined === false) return null;

    let code: string | null = null;
    if (raw.type === 'voucher') {
      const voucher = isObject(raw.voucher) ? raw.voucher : {};
      // Exclusivo ou atribuído ao dono da conta: repassado, a venda do cliente iria para a plataforma.
      if (flagged(voucher.exclusive) || flagged(voucher.attributable)) return null;
      code = typeof voucher.code === 'string' ? voucher.code.trim() : null;
      if (!code || !SAFE_CODE.test(code)) return null;
    }

    const externalId = String(raw.promotionId ?? '');
    // Sem o anunciante da oferta o link sairia com o de outra loja.
    const advertiserId = String(advertiser.id ?? '');
    const title = text(raw.title, 120);
    const url = httpsUrl(raw.url);
    const startsAt = utcDate(raw.startDate);
    const expiresAt = utcDate(raw.endDate);
    if (!/^\d{1,20}$/.test(externalId) || !/^\d{1,12}$/.test(advertiserId)) return null;
    if (!title || !url) return null;
    if (!startsAt || !expiresAt || expiresAt <= startsAt) return null;

    return {
      externalId,
      advertiserId,
      storeName: text(advertiser.name, 120),
      title,
      description: text(raw.description, 500),
      terms: text(raw.terms, 500),
      code,
      url,
      startsAt,
      expiresAt,
    };
  }

  private parseCredential(json: string): { apiToken: string; publisherId: string } {
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(json);
    } catch {
      // cai na recusa abaixo, sem expor o conteúdo
    }
    const { apiToken, publisherId } = isObject(parsed) ? parsed : ({} as Raw);
    // publisherId vai no caminho da URL: só dígitos.
    if (
      typeof apiToken !== 'string' ||
      !apiToken ||
      !/^\d{1,12}$/.test(String(publisherId ?? ''))
    ) {
      throw new CouponProviderError('Credencial da Awin incompleta: informe token e publisher ID');
    }
    return { apiToken, publisherId: String(publisherId) };
  }
}
