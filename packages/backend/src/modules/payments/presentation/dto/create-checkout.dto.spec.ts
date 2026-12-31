import { ValidationPipe } from '@nestjs/common';
import { CreateCheckoutDto } from './create-checkout.dto';

const PLAN_ID = '3f1c2a52-8f3b-4f0e-9d58-0a6b1c2d3e4f';
const meta = { type: 'body', metatype: CreateCheckoutDto } as const;

function transform(body: Record<string, unknown>) {
  return new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  }).transform(body, meta);
}

describe('CreateCheckoutDto', () => {
  it('só planId é suficiente', async () => {
    await expect(transform({ planId: PLAN_ID })).resolves.toMatchObject({ planId: PLAN_ID });
  });

  it('aceita provider "mercadopago" e currency "brl"', async () => {
    await expect(
      transform({ planId: PLAN_ID, provider: 'mercadopago', currency: 'brl' }),
    ).resolves.toMatchObject({ provider: 'mercadopago', currency: 'brl' });
  });

  it.each([
    { planId: PLAN_ID, provider: 'stripe' },
    { planId: PLAN_ID, currency: 'usd' },
    { planId: PLAN_ID, currency: 'BRL' },
    { planId: 'not-a-uuid' },
    { planId: PLAN_ID, price: 1 },
  ])('rejeita com 400: %j', async (body) => {
    await expect(transform(body)).rejects.toMatchObject({ status: 400 });
  });
});
