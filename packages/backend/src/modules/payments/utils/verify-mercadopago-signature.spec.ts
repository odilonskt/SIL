import { createHmac } from 'node:crypto';
import { verifyMercadoPagoSignature } from './verify-mercadopago-signature';

const SECRET = 'test-webhook-secret';

function buildSignature(dataId: string, xRequestId: string, secret: string, ts = '1700000000') {
  const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`;
  const hash = createHmac('sha256', secret).update(manifest).digest('hex');
  return `ts=${ts},v1=${hash}`;
}

describe('verifyMercadoPagoSignature', () => {
  it('aceita uma assinatura válida', () => {
    const xSignature = buildSignature('payment-123', 'req-1', SECRET);

    expect(
      verifyMercadoPagoSignature({
        xSignature,
        xRequestId: 'req-1',
        dataId: 'payment-123',
        secret: SECRET,
      }),
    ).toBe(true);
  });

  it('rejeita quando o dataId foi alterado depois da assinatura ser gerada', () => {
    const xSignature = buildSignature('payment-123', 'req-1', SECRET);

    expect(
      verifyMercadoPagoSignature({
        xSignature,
        xRequestId: 'req-1',
        dataId: 'payment-999-adulterado',
        secret: SECRET,
      }),
    ).toBe(false);
  });

  it('rejeita quando o x-request-id foi alterado', () => {
    const xSignature = buildSignature('payment-123', 'req-1', SECRET);

    expect(
      verifyMercadoPagoSignature({
        xSignature,
        xRequestId: 'req-adulterado',
        dataId: 'payment-123',
        secret: SECRET,
      }),
    ).toBe(false);
  });

  it('rejeita quando assinada com o segredo errado', () => {
    const xSignature = buildSignature('payment-123', 'req-1', 'segredo-errado');

    expect(
      verifyMercadoPagoSignature({
        xSignature,
        xRequestId: 'req-1',
        dataId: 'payment-123',
        secret: SECRET,
      }),
    ).toBe(false);
  });

  it('rejeita um header sem os campos ts/v1 esperados', () => {
    expect(
      verifyMercadoPagoSignature({
        xSignature: 'formato=invalido',
        xRequestId: 'req-1',
        dataId: 'payment-123',
        secret: SECRET,
      }),
    ).toBe(false);
  });

  it('rejeita uma assinatura de tamanho/hex inválido sem lançar exceção', () => {
    expect(
      verifyMercadoPagoSignature({
        xSignature: 'ts=1700000000,v1=curto',
        xRequestId: 'req-1',
        dataId: 'payment-123',
        secret: SECRET,
      }),
    ).toBe(false);
  });
});
