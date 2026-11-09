import { createHmac } from 'node:crypto';
import { REPLAY_WINDOW_SECONDS, verifyMercadoPagoSignature } from './verify-mercadopago-signature';

const SECRET = 'test-webhook-secret';
// Relógio simulado: 2026-11-06T12:00:00Z (nunca depende do relógio real).
const NOW_MS = Date.UTC(2026, 10, 6, 12, 0, 0);
const NOW_S = Math.floor(NOW_MS / 1000);

function buildSignature(dataId: string, xRequestId: string, secret: string, ts = String(NOW_S)) {
  const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`;
  const hash = createHmac('sha256', secret).update(manifest).digest('hex');
  return `ts=${ts},v1=${hash}`;
}

const verify = (
  xSignature: string,
  overrides: Partial<{ dataId: string; xRequestId: string }> = {},
) =>
  verifyMercadoPagoSignature({
    xSignature,
    xRequestId: overrides.xRequestId ?? 'req-1',
    dataId: overrides.dataId ?? 'payment-123',
    secret: SECRET,
    now: NOW_MS,
  });

describe('verifyMercadoPagoSignature', () => {
  it('aceita uma assinatura válida e recente', () => {
    expect(verify(buildSignature('payment-123', 'req-1', SECRET))).toBe(true);
  });

  it('rejeita quando o dataId foi alterado depois da assinatura ser gerada', () => {
    const xSignature = buildSignature('payment-123', 'req-1', SECRET);
    expect(verify(xSignature, { dataId: 'payment-999-adulterado' })).toBe(false);
  });

  it('rejeita quando o x-request-id foi alterado', () => {
    const xSignature = buildSignature('payment-123', 'req-1', SECRET);
    expect(verify(xSignature, { xRequestId: 'req-adulterado' })).toBe(false);
  });

  it('rejeita quando assinada com o segredo errado', () => {
    expect(verify(buildSignature('payment-123', 'req-1', 'segredo-errado'))).toBe(false);
  });

  it('rejeita um header sem os campos ts/v1 esperados', () => {
    expect(verify('formato=invalido')).toBe(false);
  });

  it('rejeita uma assinatura de tamanho/hex inválido sem lançar exceção', () => {
    expect(verify(`ts=${NOW_S},v1=curto`)).toBe(false);
  });

  describe('janela de replay (relógio simulado)', () => {
    it('janela é larga (24h) por não haver garantia de que reentregas renovam o ts', () => {
      expect(REPLAY_WINDOW_SECONDS).toBe(86_400);
    });

    it('aceita reentrega com ts de 20 minutos atrás (cadência de 15 min do Mercado Pago)', () => {
      const ts = String(NOW_S - 20 * 60);
      expect(verify(buildSignature('payment-123', 'req-1', SECRET, ts))).toBe(true);
    });

    it('aceita ts exatamente no limite da janela', () => {
      const ts = String(NOW_S - REPLAY_WINDOW_SECONDS);
      expect(verify(buildSignature('payment-123', 'req-1', SECRET, ts))).toBe(true);
    });

    it('rejeita HMAC válido com ts mais antigo que a janela', () => {
      const ts = String(NOW_S - REPLAY_WINDOW_SECONDS - 1);
      expect(verify(buildSignature('payment-123', 'req-1', SECRET, ts))).toBe(false);
    });

    it('rejeita HMAC válido com ts no futuro além da janela', () => {
      const ts = String(NOW_S + REPLAY_WINDOW_SECONDS + 1);
      expect(verify(buildSignature('payment-123', 'req-1', SECRET, ts))).toBe(false);
    });

    it('rejeita HMAC válido com ts não numérico, sem lançar exceção', () => {
      expect(verify(buildSignature('payment-123', 'req-1', SECRET, 'abc'))).toBe(false);
    });

    it('rejeita HMAC válido com ts decimal/negativo/com sinal', () => {
      for (const ts of ['1.5', '-10', '+10', '1e3']) {
        expect(verify(buildSignature('payment-123', 'req-1', SECRET, ts))).toBe(false);
      }
    });

    it('aceita ts em milissegundos (13 dígitos) do instante atual', () => {
      expect(verify(buildSignature('payment-123', 'req-1', SECRET, String(NOW_MS)))).toBe(true);
    });

    it('rejeita ts em milissegundos fora da janela', () => {
      const ts = String(NOW_MS - (REPLAY_WINDOW_SECONDS + 1) * 1000);
      expect(verify(buildSignature('payment-123', 'req-1', SECRET, ts))).toBe(false);
    });

    it('rejeita o ts antigo de 2023 que as fixtures usavam antes', () => {
      expect(verify(buildSignature('payment-123', 'req-1', SECRET, '1700000000'))).toBe(false);
    });
  });
});
