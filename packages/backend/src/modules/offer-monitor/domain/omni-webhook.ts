import { createHmac } from 'node:crypto';
import { timingSafeStringEqual } from '../../shared/crypto/timing-safe-equal';
import { extractUrls } from './offer-identity';

/**
 * Webhook do Omni Z-API (docs: developer.omni.z-api.io/webhooks/signature e /payloads). Regras PURAS: verificar a
 * assinatura e extrair, do corpo, SÓ o id do grupo e as URLs. O telefone, o nome e o LID de quem escreveu, o nome do
 * grupo e o texto da mensagem não saem desta função (minimização, art. 6º III da LGPD): não há campo para eles no
 * retorno, então não têm como vazar para banco, fila ou log.
 */

export interface SignatureInput {
  /** Header `x-webhook-signature`: `t={unix},v1={hmac hex}`. */
  signatureHeader: string | undefined;
  /** Header `x-idempotency-key`: `{topic}:{partition}:{offset}`. Entra no cálculo. */
  idempotencyKey: string | undefined;
  /** Corpo literal (já descomprimido), byte a byte como chegou. */
  rawBody: string;
  secret: string;
  now: Date;
  toleranceSeconds: number;
}

interface ParsedSignature {
  timestamp: number;
  hmac: string;
}

function parseSignatureHeader(header: string | undefined): ParsedSignature | null {
  if (!header) {
    return null;
  }
  const parts = new Map(
    header.split(',').map((piece) => {
      const index = piece.indexOf('=');
      return [piece.slice(0, index).trim(), piece.slice(index + 1).trim()] as const;
    }),
  );
  const timestamp = Number(parts.get('t'));
  const hmac = parts.get('v1');
  if (!Number.isInteger(timestamp) || !hmac || !/^[0-9a-f]{64}$/.test(hmac)) {
    return null;
  }
  return { timestamp, hmac };
}

/** `topic:partition:offset`, com `topic` podendo ter pontos; separa pela direita. */
function parseIdempotencyKey(key: string | undefined) {
  if (!key) {
    return null;
  }
  const parts = key.split(':');
  if (parts.length < 3) {
    return null;
  }
  const offset = parts[parts.length - 1];
  const partition = parts[parts.length - 2];
  const topic = parts.slice(0, -2).join(':');
  return topic && partition && offset ? { topic, partition, offset } : null;
}

/** HMAC-SHA256 sobre `{t}\n{topic}\n{partition}\n{offset}\n{corpo}`, em tempo constante e dentro da tolerância. */
export function verifyOmniSignature(input: SignatureInput): boolean {
  const signature = parseSignatureHeader(input.signatureHeader);
  const key = parseIdempotencyKey(input.idempotencyKey);
  if (signature === null || key === null || input.secret.length === 0) {
    return false;
  }
  const driftSeconds = Math.abs(input.now.getTime() / 1000 - signature.timestamp);
  if (driftSeconds > input.toleranceSeconds) {
    return false;
  }
  const canonical = `${signature.timestamp}\n${key.topic}\n${key.partition}\n${key.offset}\n${input.rawBody}`;
  const expected = createHmac('sha256', input.secret).update(canonical).digest('hex');
  return timingSafeStringEqual(expected, signature.hmac);
}

export interface GroupOfferMessage {
  groupId: string;
  urls: string[];
}

interface ContentLike {
  type?: unknown;
  message?: unknown;
  internal_information?: { group_id?: unknown } | null;
}

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

/**
 * Uma mensagem de grupo RECEBIDA (não enviada por nós) de canal WhatsApp Web, reduzida a `{groupId, urls}`.
 * `null` para tudo o mais: conversa individual, mensagem nossa (evita laço), outro tipo de canal, sem URL.
 */
export function parseOmniGroupMessage(payload: unknown, maxUrls: number): GroupOfferMessage | null {
  const message = asRecord(asRecord(payload)?.message);
  if (message === null) {
    return null;
  }
  const metadata = asRecord(message.metadata);
  if (metadata?.from_me !== false || metadata.middleware !== 'Z_API_WHATSAPP') {
    return null;
  }
  const contents = Array.isArray(message.contents) ? (message.contents as ContentLike[]) : [];
  const attachments = Array.isArray(message.attachments)
    ? (message.attachments as ContentLike[])
    : [];

  const groupId = [...contents, ...attachments]
    .map((item) => asRecord(item)?.internal_information)
    .map((info) => asRecord(info)?.group_id)
    .find((id): id is string => typeof id === 'string' && id.length > 0);
  if (groupId === undefined) {
    return null;
  }

  const text = contents
    .filter((item) => item?.type === 'TEXT' && typeof item.message === 'string')
    .map((item) => item.message as string)
    .join('\n');
  const urls = extractUrls(text, maxUrls);
  return urls.length === 0 ? null : { groupId, urls };
}
