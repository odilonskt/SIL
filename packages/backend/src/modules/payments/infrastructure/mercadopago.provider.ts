import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { fetchWithTimeout } from '../../shared/http/fetch-with-timeout';
import {
  CreateCheckoutParams,
  CreateCheckoutResult,
  PaymentEvent,
  PaymentNotification,
  PaymentProvider,
} from '../domain/payment.ports';
import { paymentIdFromReference } from '../domain/payment-rules';
import { verifyMercadoPagoSignature } from './mercadopago-signature';

const API = 'https://api.mercadopago.com';
// Nome na fatura do cartão: reduz contestação por cobrança não reconhecida.
const STATEMENT_DESCRIPTOR = 'SIL';
// Tolerância a relógio adiantado: o Mercado Pago rejeita início de validade no futuro.
const CLOCK_SKEW_MS = 60 * 1000;
// Vencimento do boleto/Pix gerado: mínimo de 3 dias recomendado pela doc (compensação de até 2 h úteis). Cabe na
// janela de releitura da reconciliação (7 dias).
const OFFLINE_PAYMENT_TTL_MS = 3 * 24 * 60 * 60 * 1000;
const UNAVAILABLE = 'Pagamento indisponível no momento. Tente novamente mais tarde.';

interface MercadoPagoPayment {
  id: number;
  status: string;
  status_detail?: string | null;
  transaction_amount: number;
  currency_id?: string | null;
  external_reference?: string | null;
}

// Formato do Checkout Pro: ISO 8601 com offset (yyyy-MM-ddTHH:mm:ss.SSS+00:00).
const toMercadoPagoDate = (date: Date) => date.toISOString().replace('Z', '+00:00');

/** Checkout Pro: o comprador paga no ambiente do Mercado Pago; nenhum dado de cartão passa pelo SIL. */
@Injectable()
export class MercadoPagoProvider implements PaymentProvider {
  readonly name = 'mercadopago' as const;
  private readonly logger = new Logger(MercadoPagoProvider.name);

  constructor(private readonly config: ConfigService) {}

  async createCheckout(params: CreateCheckoutParams): Promise<CreateCheckoutResult> {
    const apiBaseUrl = this.config.get<string>('API_BASE_URL') ?? 'http://localhost:3001';
    const preference = await this.request<{ init_point: string }>('/checkout/preferences', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Idempotency-Key': params.paymentId,
      },
      body: JSON.stringify({
        items: [
          {
            id: params.paymentId,
            title: params.description,
            quantity: 1,
            unit_price: params.amountInMinor / 100,
            currency_id: params.currency.toUpperCase(),
          },
        ],
        ...(params.payerEmail && { payer: { email: params.payerEmail } }),
        external_reference: params.paymentId,
        statement_descriptor: STATEMENT_DESCRIPTOR,
        back_urls: {
          success: params.successUrl,
          failure: params.failureUrl,
          pending: params.pendingUrl,
        },
        // O Mercado Pago recusa (400) `auto_return` com retorno sem https, como localhost.
        ...(params.successUrl.startsWith('https://') && { auto_return: 'approved' }),
        expires: true,
        expiration_date_from: toMercadoPagoDate(new Date(Date.now() - CLOCK_SKEW_MS)),
        expiration_date_to: toMercadoPagoDate(params.expiresAt),
        date_of_expiration: toMercadoPagoDate(new Date(Date.now() + OFFLINE_PAYMENT_TTL_MS)),
        // `source_news=webhooks`: só Webhooks (assinados); sem a IPN antiga, que não dá para verificar.
        notification_url: `${apiBaseUrl}/api/v1/payments/webhooks/mercadopago?source_news=webhooks`,
      }),
    });
    return { checkoutUrl: preference.init_point };
  }

  async parseNotification({ headers, query }: PaymentNotification): Promise<PaymentEvent | null> {
    const dataId = query['data.id'];
    const xSignature = headers['x-signature'];
    const xRequestId = headers['x-request-id'];
    if (!dataId || !xSignature || !xRequestId) {
      throw new BadRequestException('Notificação inválida: faltam parâmetros obrigatórios');
    }

    const secret = this.config.get<string>('MERCADOPAGO_WEBHOOK_SECRET');
    if (!secret) {
      this.logger.error('MERCADOPAGO_WEBHOOK_SECRET não configurado: webhook recusado');
      throw new ServiceUnavailableException(UNAVAILABLE);
    }
    if (!verifyMercadoPagoSignature({ xSignature, xRequestId, dataId, secret })) {
      throw new UnauthorizedException('Assinatura do webhook inválida');
    }

    // Outros tópicos (ex.: chargebacks, com outro tipo de id) não são consultados: a contestação também muda o
    // status do próprio pagamento, que chega no tópico `payment`.
    if (query.type && query.type !== 'payment') {
      return null;
    }
    // O id vai direto na URL: só dígitos.
    if (!/^\d+$/.test(dataId)) {
      throw new BadRequestException('Identificador de pagamento inválido');
    }

    return this.toEvent(await this.request<MercadoPagoPayment>(`/v1/payments/${dataId}`));
  }

  async findApprovedPayment(paymentId: string): Promise<PaymentEvent | null> {
    const query = new URLSearchParams({
      external_reference: paymentId,
      sort: 'date_created',
      criteria: 'desc',
    });
    const body = await this.request<{ results?: MercadoPagoPayment[] }>(
      `/v1/payments/search?${query}`,
    );
    const approved = body.results?.find((payment) => payment.status === 'approved');
    return approved ? this.toEvent(approved) : null;
  }

  private toEvent(payment: MercadoPagoPayment): PaymentEvent {
    const detail = payment.status_detail ?? '';
    const base = {
      eventId: `${payment.id}:${payment.status}:${detail}`,
      providerPaymentId: String(payment.id),
      paymentId: paymentIdFromReference(payment.external_reference),
      amountInMinor: Math.round(payment.transaction_amount * 100),
      currency: payment.currency_id?.toLowerCase() ?? null,
    };
    switch (payment.status) {
      case 'approved':
        return {
          ...base,
          status: 'CONFIRMED',
          partiallyRefunded: detail === 'partially_refunded',
        };
      case 'rejected':
      case 'cancelled':
        return { ...base, status: 'FAILED' };
      case 'refunded':
        return { ...base, status: 'REVERSED', reversalKind: 'refunded' };
      case 'charged_back':
        // `reimbursed`: o valor voltou ao vendedor. `settled`: o vendedor perdeu. Demais: em análise.
        return detail === 'reimbursed'
          ? { ...base, status: 'RESTORED' }
          : {
              ...base,
              status: 'REVERSED',
              reversalKind: 'charged_back',
              disputeLost: detail === 'settled',
            };
      default:
        return { ...base, status: 'PENDING' };
    }
  }

  /** Erro do Mercado Pago vira 503 neutro (o webhook é reentregue); o corpo da resposta não é logado. */
  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const accessToken = this.config.get<string>('MERCADOPAGO_ACCESS_TOKEN');
    if (!accessToken) {
      this.logger.error('MERCADOPAGO_ACCESS_TOKEN não configurado');
      throw new ServiceUnavailableException(UNAVAILABLE);
    }
    const response = await fetchWithTimeout(`${API}${path}`, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) {
      this.logger.warn(`Mercado Pago respondeu ${response.status}`);
      throw new ServiceUnavailableException(UNAVAILABLE);
    }
    return (await response.json()) as T;
  }
}
