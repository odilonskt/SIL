import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { fetchWithTimeout } from '../../shared/http/fetch-with-timeout';
import {
  CreateCheckoutParams,
  CreateCheckoutResult,
  NormalizedPaymentEvent,
  NormalizedPaymentEventRaw,
  PaymentProvider,
} from '../interfaces/payment-provider.interface';
import { majorToMinor } from '../utils/currency';
import { verifyMercadoPagoSignature } from '../utils/verify-mercadopago-signature';

export interface MercadoPagoPayment {
  id: number;
  status: string;
  transaction_amount: number;
  currency_id?: string | null;
  external_reference?: string | null;
  date_created?: string | null;
  date_last_updated?: string | null;
}

export interface MercadoPagoSearchResult {
  payments: MercadoPagoPayment[];
  /**
   * true quando o teto de páginas foi atingido com resultados ainda por buscar. A busca é
   * em ordem decrescente de data: os pagamentos MAIS ANTIGOS da janela ficaram de fora.
   */
  truncated: boolean;
}

export interface MercadoPagoSearchParams {
  beginDate: Date;
  endDate: Date;
  /** Teto de páginas por execução: a reconciliação nunca fica em laço aberto. */
  maxPages?: number;
}

const SEARCH_PAGE_SIZE = 50;
const SEARCH_DEFAULT_MAX_PAGES = 20;

interface MercadoPagoPreference {
  id: string;
  init_point: string;
  sandbox_init_point: string;
}

interface VerifySignatureParams {
  xSignature: string;
  xRequestId: string;
  dataId: string;
}

// O unit_price (com desconto) fica gravado na preferência; validade curta evita
// reaproveitar o mesmo init_point com desconto em compras futuras.
const PREFERENCE_TTL_MS = 60 * 60 * 1000;
// Tolerância a relógio adiantado: o Mercado Pago rejeita from no futuro.
const PREFERENCE_CLOCK_SKEW_MS = 60 * 1000;

// Formato do Checkout Pro: ISO 8601 com offset (yyyy-MM-ddTHH:mm:ss.SSS+00:00).
const toMercadoPagoDate = (date: Date) => date.toISOString().replace('Z', '+00:00');

/**
 * Lógica do Mercado Pago extraída de `payments.service.ts` sem mudar comportamento
 * observável (mesmos campos enviados à API, mesma `currency_id: 'BRL'` fixa, mesma
 * verificação de assinatura). Ver `openspec/changes/add-stripe-payment-provider/`.
 *
 * `createCheckout`/`parseWebhookEvent` satisfazem o contrato comum `PaymentProvider`
 * (usado para resolução por nome e para os testes de contrato). O fluxo real do
 * webhook em `PaymentsService.handleMercadoPagoWebhook` continua chamando
 * `verifySignature`/`fetchRealPayment` diretamente (não via `parseWebhookEvent`)
 * para preservar, byte a byte, a ordem de operações já coberta pelos testes
 * existentes (ex.: notificação duplicada nunca chega a consultar a API) — unificar
 * os dois fluxos exigiria uma segunda chamada "barata" ao provider só para calcular
 * a chave de idempotência antes de buscar o pagamento, o que o shape genérico
 * `parseWebhookEvent` (uma função só, já consultando a API) não permite sem
 * reescrever a ordem observável. `parseWebhookEvent` abaixo implementa o mesmo
 * fluxo de ponta a ponta (fica correto e testável por contrato), só não é o
 * caminho usado pelo endpoint hoje.
 */
@Injectable()
export class MercadoPagoProvider implements PaymentProvider {
  readonly name = 'mercadopago' as const;

  constructor(private readonly configService: ConfigService) {}

  async createCheckout(params: CreateCheckoutParams): Promise<CreateCheckoutResult> {
    const accessToken = this.getAccessTokenOrThrow();
    const apiBaseUrl = this.configService.get<string>('API_BASE_URL') ?? 'http://localhost:3001';

    const now = Date.now();
    const preference = await this.createPreference(accessToken, {
      items: [
        {
          title: params.description,
          quantity: 1,
          // amount vem na menor unidade (centavos); Mercado Pago espera a unidade "de face".
          unit_price: params.amount / 100,
          // Decisão explícita (design.md): o Mercado Pago sempre cobra em BRL, mesmo que
          // `params.currency` traga outra moeda — mudar isso reabriria uma decisão de
          // produto (issue #100) não pedida por este change.
          currency_id: 'BRL',
        },
      ],
      external_reference: params.externalReference,
      back_urls: {
        success: params.successUrl,
        failure: params.failureUrl,
        pending: params.pendingUrl ?? params.failureUrl,
      },
      expires: true,
      expiration_date_from: toMercadoPagoDate(new Date(now - PREFERENCE_CLOCK_SKEW_MS)),
      expiration_date_to: toMercadoPagoDate(new Date(now + PREFERENCE_TTL_MS)),
      auto_return: 'approved',
      notification_url: `${apiBaseUrl}/api/v1/payments/webhooks/mercadopago`,
    });

    return { checkoutUrl: preference.init_point };
  }

  async parseWebhookEvent(raw: NormalizedPaymentEventRaw): Promise<NormalizedPaymentEvent> {
    const dataId = raw.query['data.id'];
    const xSignature = raw.headers['x-signature'];
    const xRequestId = raw.headers['x-request-id'];

    this.verifySignature({ xSignature, xRequestId, dataId });

    const payment = await this.fetchRealPayment(dataId);

    // Mercado Pago só cobra em BRL (ver createPreference): o valor é majorToMinor em BRL.
    return {
      externalEventId: dataId,
      eventType: `payment.${payment.status}`,
      externalReference: payment.external_reference ?? null,
      paymentId: null,
      paymentExternalReference: String(payment.id),
      providerPaymentIntentId: null,
      currency: 'brl',
      amountInMinor: majorToMinor(payment.transaction_amount, 'brl'),
      status: payment.status === 'approved' ? 'CONFIRMED' : 'IGNORED',
    };
  }

  /** Lança 503/401 conforme o caso; não retorna um booleano para nunca ser ignorado silenciosamente. */
  verifySignature({ xSignature, xRequestId, dataId }: VerifySignatureParams): void {
    const secret = this.configService.get<string>('MERCADOPAGO_WEBHOOK_SECRET');
    if (!secret) {
      throw new ServiceUnavailableException(
        'Webhook do Mercado Pago não configurado (falta MERCADOPAGO_WEBHOOK_SECRET)',
      );
    }

    const isValid = verifyMercadoPagoSignature({ xSignature, xRequestId, dataId, secret });
    if (!isValid) {
      throw new UnauthorizedException('Assinatura do webhook inválida');
    }
  }

  async fetchRealPayment(paymentId: string): Promise<MercadoPagoPayment> {
    // O id vai direto na URL: só dígitos (id numérico do Mercado Pago). Qualquer outra
    // coisa (`../`, `?`, `#`, `%2f`) nunca chega a virar requisição.
    if (!/^\d+$/.test(paymentId)) {
      throw new BadRequestException('Identificador de pagamento inválido');
    }
    const accessToken = this.getAccessTokenOrThrow(
      'MERCADOPAGO_ACCESS_TOKEN não configurado — não é possível confirmar o pagamento com o Mercado Pago',
    );

    const response = await fetchWithTimeout(
      `https://api.mercadopago.com/v1/payments/${paymentId}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );

    if (!response.ok) {
      throw new BadRequestException(
        'Não foi possível consultar o pagamento na API do Mercado Pago',
      );
    }

    return response.json() as Promise<MercadoPagoPayment>;
  }

  /**
   * Lista pagamentos criados na janela, para a reconciliação diária. Usa a API
   * oficial `GET /v1/payments/search` (paginada por `offset`). Só leitura.
   */
  async searchPayments({
    beginDate,
    endDate,
    maxPages = SEARCH_DEFAULT_MAX_PAGES,
  }: MercadoPagoSearchParams): Promise<MercadoPagoSearchResult> {
    const accessToken = this.getAccessTokenOrThrow(
      'MERCADOPAGO_ACCESS_TOKEN não configurado — não é possível reconciliar pagamentos',
    );

    const results: MercadoPagoPayment[] = [];
    let truncated = true;
    for (let page = 0; page < maxPages; page += 1) {
      const query = new URLSearchParams({
        sort: 'date_created',
        criteria: 'desc',
        range: 'date_created',
        begin_date: toMercadoPagoDate(beginDate),
        end_date: toMercadoPagoDate(endDate),
        limit: String(SEARCH_PAGE_SIZE),
        offset: String(page * SEARCH_PAGE_SIZE),
      });
      // Com tempo limite (#59): se a API travar, o job falha e o BullMQ retenta, em vez de
      // ficar pendurado para sempre.
      const response = await fetchWithTimeout(
        `https://api.mercadopago.com/v1/payments/search?${query}`,
        { headers: { Authorization: `Bearer ${accessToken}` } },
      );
      if (!response.ok) {
        throw new BadRequestException('Não foi possível listar pagamentos na API do Mercado Pago');
      }
      const body = (await response.json()) as {
        results?: MercadoPagoPayment[];
        paging?: { total?: number };
      };
      const pageResults = body.results ?? [];
      results.push(...pageResults);
      const total = body.paging?.total ?? 0;
      if (pageResults.length < SEARCH_PAGE_SIZE || results.length >= total) {
        truncated = false;
        break;
      }
    }
    return { payments: results, truncated };
  }

  private async createPreference(
    accessToken: string,
    body: Record<string, unknown>,
  ): Promise<MercadoPagoPreference> {
    const response = await fetchWithTimeout('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      throw new BadRequestException('Não foi possível criar o checkout no Mercado Pago');
    }

    return response.json() as Promise<MercadoPagoPreference>;
  }

  private getAccessTokenOrThrow(
    message = 'MERCADOPAGO_ACCESS_TOKEN não configurado — checkout indisponível',
  ): string {
    const accessToken = this.configService.get<string>('MERCADOPAGO_ACCESS_TOKEN');
    if (!accessToken) {
      throw new ServiceUnavailableException(message);
    }
    return accessToken;
  }
}
