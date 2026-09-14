import { createHmac, timingSafeEqual } from 'node:crypto';

interface VerifySignatureInput {
  xSignature: string;
  xRequestId: string;
  dataId: string;
  secret: string;
}

// Esquema oficial do Mercado Pago: o header x-signature vem como
// "ts=<timestamp>,v1=<hash>". O manifest é montado com id/request-id/ts
// nessa ordem exata e assinado com HMAC-SHA256 usando o segredo do painel
// de Webhooks. Conferido contra a documentação oficial deles antes de
// implementar (não escrito de memória).
export function verifyMercadoPagoSignature({
  xSignature,
  xRequestId,
  dataId,
  secret,
}: VerifySignatureInput): boolean {
  const parts: Record<string, string> = {};
  for (const part of xSignature.split(',')) {
    const [key, value] = part.split('=');
    if (key && value) {
      parts[key.trim()] = value.trim();
    }
  }

  const ts = parts.ts;
  const receivedHash = parts.v1;
  if (!ts || !receivedHash) {
    return false;
  }

  const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`;
  const expectedHash = createHmac('sha256', secret)
    .update(manifest)
    .digest('hex');

  const expectedBuffer = Buffer.from(expectedHash, 'hex');
  const receivedBuffer = Buffer.from(receivedHash, 'hex');

  if (expectedBuffer.length !== receivedBuffer.length) {
    return false;
  }

  return timingSafeEqual(expectedBuffer, receivedBuffer);
}
