import { createHmac } from 'node:crypto';
import {
  BadRequestException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MercadoPagoProvider } from './mercadopago.provider';

const ACCESS_TOKEN = 'mp-access-token';
const WEBHOOK_SECRET = 'webhook-secret';

function buildSignature(
  dataId: string,
  xRequestId: string,
  secret: string,
  ts = String(Math.floor(Date.now() / 1000)),
) {
  const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`;
  const hash = createHmac('sha256', secret).update(manifest).digest('hex');
  return `ts=${ts},v1=${hash}`;
}

function build(env: Record<string, string | undefined> = {}) {
  const config: Record<string, string | undefined> = {
    MERCADOPAGO_ACCESS_TOKEN: ACCESS_TOKEN,
    MERCADOPAGO_WEBHOOK_SECRET: WEBHOOK_SECRET,
    FRONTEND_URL: 'https://app.example.com',
    API_BASE_URL: 'https://api.example.com',
    ...env,
  };
  const configService = { get: jest.fn((k: string) => config[k]) } as unknown as ConfigService;
  const provider = new MercadoPagoProvider(configService);
  const fetchMock = jest.fn();
  global.fetch = fetchMock as unknown as typeof fetch;
  return { provider, fetchMock, configService };
}

describe('MercadoPagoProvider', () => {
  it('declara name = "mercadopago"', () => {
    const { provider } = build();
    expect(provider.name).toBe('mercadopago');
  });

  describe('createCheckout', () => {
    it('WHEN MERCADOPAGO_ACCESS_TOKEN não está configurado THEN recusa com 503', async () => {
      const { provider } = build({ MERCADOPAGO_ACCESS_TOKEN: undefined });

      await expect(
        provider.createCheckout({
          amount: 10000,
          currency: 'brl',
          description: 'Plano Pro',
          externalReference: 'user-1:plan-1',
          successUrl: 'https://app.example.com/success',
          failureUrl: 'https://app.example.com/failure',
          pendingUrl: 'https://app.example.com/pending',
        }),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('WHEN a API do Mercado Pago recusa a preferência THEN propaga erro, sem checkoutUrl inventada', async () => {
      const { provider, fetchMock } = build();
      fetchMock.mockResolvedValue({ ok: false });

      await expect(
        provider.createCheckout({
          amount: 10000,
          currency: 'usd',
          description: 'Plano Pro',
          externalReference: 'user-1:plan-1',
          successUrl: 'https://app.example.com/success',
          failureUrl: 'https://app.example.com/failure',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('envia os mesmos campos de sempre para a API do Mercado Pago, sempre currency_id "BRL" fixo mesmo recebendo outra moeda', async () => {
      const { provider, fetchMock } = build();
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({
          id: 'pref-1',
          init_point: 'https://mp.example/checkout',
          sandbox_init_point: 's',
        }),
      });

      const result = await provider.createCheckout({
        amount: 10000,
        currency: 'usd', // ignorado de propósito pelo Mercado Pago (decisão registrada em design.md)
        description: 'Plano Pro',
        externalReference: 'user-1:plan-1',
        successUrl: 'https://app.example.com/settings/billing?status=success',
        failureUrl: 'https://app.example.com/settings/billing?status=failure',
        pendingUrl: 'https://app.example.com/settings/billing?status=pending',
      });

      expect(result).toEqual({ checkoutUrl: 'https://mp.example/checkout' });
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe('https://api.mercadopago.com/checkout/preferences');
      expect(init.headers.Authorization).toBe(`Bearer ${ACCESS_TOKEN}`);
      const body = JSON.parse(init.body);
      expect(body.items).toEqual([
        { title: 'Plano Pro', quantity: 1, unit_price: 100, currency_id: 'BRL' },
      ]);
      expect(body.external_reference).toBe('user-1:plan-1');
      expect(body.back_urls).toEqual({
        success: 'https://app.example.com/settings/billing?status=success',
        failure: 'https://app.example.com/settings/billing?status=failure',
        pending: 'https://app.example.com/settings/billing?status=pending',
      });
      expect(body.expires).toBe(true);
      expect(typeof body.expiration_date_from).toBe('string');
      expect(typeof body.expiration_date_to).toBe('string');
      expect(body.auto_return).toBe('approved');
      expect(body.notification_url).toBe(
        'https://api.example.com/api/v1/payments/webhooks/mercadopago',
      );
    });
  });

  describe('verifySignature', () => {
    it('WHEN MERCADOPAGO_WEBHOOK_SECRET não está configurado THEN lança 503', () => {
      const { provider } = build({ MERCADOPAGO_WEBHOOK_SECRET: undefined });

      expect(() =>
        provider.verifySignature({
          xSignature: buildSignature('payment-1', 'req-1', WEBHOOK_SECRET),
          xRequestId: 'req-1',
          dataId: 'payment-1',
        }),
      ).toThrow(ServiceUnavailableException);
    });

    it('WHEN a assinatura não confere THEN lança 401', () => {
      const { provider } = build();

      expect(() =>
        provider.verifySignature({
          xSignature: 'ts=1700000000,v1=' + 'a'.repeat(64),
          xRequestId: 'req-1',
          dataId: 'payment-1',
        }),
      ).toThrow(UnauthorizedException);
    });

    it('WHEN a assinatura confere THEN não lança', () => {
      const { provider } = build();

      expect(() =>
        provider.verifySignature({
          xSignature: buildSignature('payment-1', 'req-1', WEBHOOK_SECRET),
          xRequestId: 'req-1',
          dataId: 'payment-1',
        }),
      ).not.toThrow();
    });
  });

  describe('fetchRealPayment', () => {
    it('WHEN MERCADOPAGO_ACCESS_TOKEN não está configurado THEN lança 503', async () => {
      const { provider } = build({ MERCADOPAGO_ACCESS_TOKEN: undefined });

      await expect(provider.fetchRealPayment('12345')).rejects.toThrow(
        ServiceUnavailableException,
      );
    });

    it('consulta a API real do Mercado Pago pelo id do pagamento', async () => {
      const { provider, fetchMock } = build();
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({
          id: 999,
          status: 'approved',
          transaction_amount: 49.9,
          external_reference: 'user-1:plan-1',
        }),
      });

      const payment = await provider.fetchRealPayment('12345');

      expect(fetchMock).toHaveBeenCalledWith(
        'https://api.mercadopago.com/v1/payments/12345',
        expect.objectContaining({ headers: { Authorization: `Bearer ${ACCESS_TOKEN}` } }),
      );
      expect(payment).toEqual({
        id: 999,
        status: 'approved',
        transaction_amount: 49.9,
        external_reference: 'user-1:plan-1',
      });
    });

    it.each(['../v1/users/me', '123?access_token=x', '12/34', '%2e%2e', '1.5', '', 'payment-1', '12 34'])(
      'id "%s" que não é só dígitos: 400 sem chamar a API nem interpolar na URL',
      async (id) => {
        const { provider, fetchMock } = build();

        await expect(provider.fetchRealPayment(id)).rejects.toThrow(BadRequestException);
        expect(fetchMock).not.toHaveBeenCalled();
      },
    );

    it('WHEN a API recusa a consulta THEN lança 400', async () => {
      const { provider, fetchMock } = build();
      fetchMock.mockResolvedValue({ ok: false });

      await expect(provider.fetchRealPayment('12345')).rejects.toThrow(BadRequestException);
    });
  });

  describe('searchPayments', () => {
    const range = {
      beginDate: new Date('2026-11-03T12:00:00Z'),
      endDate: new Date('2026-11-06T12:00:00Z'),
    };

    it('consulta a API oficial de busca com Bearer e janela de datas, só leitura', async () => {
      const { provider, fetchMock } = build();
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({ results: [{ id: 1 }], paging: { total: 1 } }),
      });

      const result = await provider.searchPayments(range);

      expect(result).toEqual({ payments: [{ id: 1 }], truncated: false });
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toContain('https://api.mercadopago.com/v1/payments/search?');
      expect(url).toContain('begin_date=2026-11-03T12%3A00%3A00.000%2B00%3A00');
      expect(url).toContain('range=date_created');
      expect(init.headers).toEqual({ Authorization: `Bearer ${ACCESS_TOKEN}` });
      expect(init.method).toBeUndefined();
      // Via fetchWithTimeout (#59): sempre com sinal de abort, nunca fetch cru.
      expect(init.signal).toBeInstanceOf(AbortSignal);
    });

    it('pagina por offset até esgotar os resultados', async () => {
      const { provider, fetchMock } = build();
      const page = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i }));
      fetchMock
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ results: page(50), paging: { total: 70 } }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ results: page(20), paging: { total: 70 } }),
        });

      const result = await provider.searchPayments(range);

      expect(result.payments).toHaveLength(70);
      expect(result.truncated).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(fetchMock.mock.calls[1][0]).toContain('offset=50');
    });

    it('respeita o teto de páginas (nunca laço aberto)', async () => {
      const { provider, fetchMock } = build();
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({
          results: Array.from({ length: 50 }, (_, i) => ({ id: i })),
          paging: { total: 9999 },
        }),
      });

      const result = await provider.searchPayments({ ...range, maxPages: 3 });

      expect(fetchMock).toHaveBeenCalledTimes(3);
      // Teto atingido com resultados ainda por buscar: o chamador precisa saber.
      expect(result.payments).toHaveLength(150);
      expect(result.truncated).toBe(true);
    });

    it('não marca truncado quando a última página permitida esgota exatamente os resultados', async () => {
      const { provider, fetchMock } = build();
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({
          results: Array.from({ length: 50 }, (_, i) => ({ id: i })),
          paging: { total: 100 },
        }),
      });

      const result = await provider.searchPayments({ ...range, maxPages: 2 });

      expect(result.payments).toHaveLength(100);
      expect(result.truncated).toBe(false);
    });

    it('API que trava: aborta no tempo limite em vez de pendurar o job (fetchWithTimeout)', async () => {
      jest.useFakeTimers();
      try {
        const { provider, fetchMock } = build();
        fetchMock.mockImplementation(() => new Promise(() => undefined)); // nunca responde

        const attempt = provider.searchPayments(range);
        const assertion = expect(attempt).rejects.toMatchObject({ name: 'TimeoutError' });
        await jest.advanceTimersByTimeAsync(60_000);

        await assertion;
        expect(fetchMock).toHaveBeenCalledTimes(1);
      } finally {
        jest.useRealTimers();
      }
    });

    it('sem access token: 503, sem chamar a API', async () => {
      const { provider, fetchMock } = build({ MERCADOPAGO_ACCESS_TOKEN: undefined });

      await expect(provider.searchPayments(range)).rejects.toThrow(ServiceUnavailableException);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('resposta de erro da API: BadRequest (BullMQ retenta)', async () => {
      const { provider, fetchMock } = build();
      fetchMock.mockResolvedValue({ ok: false });

      await expect(provider.searchPayments(range)).rejects.toThrow(BadRequestException);
    });
  });
});
