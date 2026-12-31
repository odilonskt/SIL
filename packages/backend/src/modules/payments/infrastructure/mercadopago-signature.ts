import { createHmac, timingSafeEqual } from 'node:crypto';

interface VerifySignatureInput {
  xSignature: string;
  xRequestId: string;
  dataId: string;
  secret: string;
  // Injetável só para teste (relógio simulado); produção usa Date.now().
  now?: number;
}

// Doc oficial do Mercado Pago (lida em 2026-11-06, ver proposal.md de
// fix-payment-webhook-idempotency para as duas URLs e o trecho citado):
// o header x-signature vem como "ts=<timestamp>,v1=<hash>", mas páginas
// oficiais diferentes mostram exemplos com unidades diferentes — um exemplo
// com ts=1704908010 (10 dígitos, segundos) e outro com
// ts=1742505638683 (13 dígitos, milissegundos). A doc não resolve a
// ambiguidade, então normalizamos pela magnitude (ver `normalizeTsToSeconds`).
const MS_THRESHOLD = 1e12;

// Janela de replay: a doc confirma que o Mercado Pago reentrega notificações
// "a cada 15 minutos" e que, a partir da 3ª tentativa, o intervalo aumenta —
// sem dizer se a reentrega assina um novo `ts` ou reaproveita o original. Uma
// janela curta (ex.: 10 min, cogitada antes desta pesquisa) rejeitaria uma
// reentrega legítima se o `ts` for preservado, e o efeito nunca seria
// reprocessado (o Mercado Pago pararia de reenviar achando que já recebemos
// 200). Como a ação já é idempotente e o status real vem sempre da API (nunca
// do corpo assinado), a janela aqui é só defesa em profundidade contra uma
// assinatura capturada há muito tempo — por isso usamos uma janela larga
// (24h) em vez de rejeitar por idade "razoável": o custo de rejeitar de menos
// é baixo (replay inofensivo), o de rejeitar de mais é perder um pagamento.
export const REPLAY_WINDOW_SECONDS = 24 * 60 * 60;

function normalizeTsToSeconds(ts: string): number | null {
  if (!/^\d+$/.test(ts)) {
    return null;
  }
  const value = Number(ts);
  if (!Number.isFinite(value)) {
    return null;
  }
  return value > MS_THRESHOLD ? Math.floor(value / 1000) : value;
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
  now = Date.now(),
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
  const expectedHash = createHmac('sha256', secret).update(manifest).digest('hex');

  const expectedBuffer = Buffer.from(expectedHash, 'hex');
  const receivedBuffer = Buffer.from(receivedHash, 'hex');

  if (expectedBuffer.length !== receivedBuffer.length) {
    return false;
  }

  if (!timingSafeEqual(expectedBuffer, receivedBuffer)) {
    return false;
  }

  // HMAC válido não basta: um `ts` não numérico ou fora da janela de replay
  // (passado ou futuro) também invalida, mesmo com hash correto.
  const tsSeconds = normalizeTsToSeconds(ts);
  if (tsSeconds === null) {
    return false;
  }

  const ageSeconds = Math.abs(Math.floor(now / 1000) - tsSeconds);
  return ageSeconds <= REPLAY_WINDOW_SECONDS;
}
