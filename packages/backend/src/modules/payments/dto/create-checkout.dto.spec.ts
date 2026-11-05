import { ValidationPipe } from '@nestjs/common';
import { CreateCheckoutDto } from './create-checkout.dto';

const PLAN_ID = '3f1c2a52-8f3b-4f0e-9d58-0a6b1c2d3e4f';
const meta = { type: 'body', metatype: CreateCheckoutDto } as const;

function pipe() {
  return new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
}

describe('CreateCheckoutDto', () => {
  it('WHEN provider não é informado THEN é aceito e assume "mercadopago" (compatibilidade com chamadas existentes)', async () => {
    const result = await pipe().transform({ planId: PLAN_ID }, meta);
    expect(result.provider).toBe('mercadopago');
  });

  it('WHEN provider é "mercadopago" sem currency THEN é aceito (currency não é exigida)', async () => {
    const result = await pipe().transform({ planId: PLAN_ID, provider: 'mercadopago' }, meta);
    expect(result.provider).toBe('mercadopago');
  });

  it('WHEN provider é "stripe" sem currency THEN é rejeitado com 400', async () => {
    await expect(
      pipe().transform({ planId: PLAN_ID, provider: 'stripe' }, meta),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('WHEN provider é "stripe" com currency válida (ISO 4217, 3 letras minúsculas) THEN é aceito', async () => {
    const result = await pipe().transform(
      { planId: PLAN_ID, provider: 'stripe', currency: 'usd' },
      meta,
    );
    expect(result.provider).toBe('stripe');
    expect(result.currency).toBe('usd');
  });

  it('WHEN currency não segue o formato ISO 4217 minúsculo THEN é rejeitado com 400', async () => {
    await expect(
      pipe().transform({ planId: PLAN_ID, provider: 'stripe', currency: 'USD' }, meta),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      pipe().transform({ planId: PLAN_ID, provider: 'stripe', currency: 'dollars' }, meta),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('WHEN provider é um nome não suportado THEN é rejeitado com 400', async () => {
    await expect(
      pipe().transform({ planId: PLAN_ID, provider: 'paypal' }, meta),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('WHEN planId não é um UUID THEN é rejeitado com 400', async () => {
    await expect(pipe().transform({ planId: 'not-a-uuid' }, meta)).rejects.toMatchObject({
      status: 400,
    });
  });

  it('campos desconhecidos (ex.: price) continuam rejeitados pelo DTO', async () => {
    await expect(pipe().transform({ planId: PLAN_ID, price: 1 }, meta)).rejects.toMatchObject({
      status: 400,
    });
  });

  // Regressão da #342: `@Matches` sozinho só confere o FORMATO (3 letras minúsculas),
  // não se o código é um ISO 4217 real — "zzz" passava e só falharia na Stripe, com um
  // erro menos claro que um 400 de validação local. `@IsISO4217CurrencyCode` fecha isso.
  it('WHEN currency tem 3 letras minúsculas mas não é um código ISO 4217 real THEN é rejeitado com 400 (#342)', async () => {
    await expect(
      pipe().transform({ planId: PLAN_ID, provider: 'stripe', currency: 'zzz' }, meta),
    ).rejects.toMatchObject({ status: 400 });
  });
});
