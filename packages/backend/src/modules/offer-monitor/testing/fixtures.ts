import { createHmac } from 'node:crypto';
import { Monitor } from '../domain/monitor.types';

/** 12:00 em Brasília (dentro da janela padrão 8h-22h e fora do silêncio). */
export const NOON = new Date('2026-11-18T15:00:00Z');
/** 22:30 em Brasília: dentro do silêncio noturno da Z-API. */
export const NIGHT = new Date('2026-11-19T01:30:00Z');

let counter = 0;

export function makeMonitor(over: Partial<Monitor> = {}): Monitor {
  counter += 1;
  return {
    id: `mon-${counter}`,
    userId: 'u1',
    name: 'Ofertas',
    status: 'ACTIVE',
    destinationConnectionId: 'c1',
    destinationPlatform: 'TELEGRAM',
    intervalSeconds: 600,
    windowStartHour: 8,
    windowEndHour: 22,
    minDiscountPct: 0,
    keywords: [],
    stores: [],
    consecutiveFailures: 0,
    lastTickAt: null,
    createdAt: new Date('2026-11-18T10:00:00Z'),
    sources: [],
    ...over,
  };
}

/** Assina como o Omni (docs `webhooks/signature`): HMAC-SHA256 sobre `{t}\n{topic}\n{partition}\n{offset}\n{corpo}`. */
export function signOmni(secret: string, idempotencyKey: string, body: string, at: Date): string {
  const t = Math.floor(at.getTime() / 1000);
  const parts = idempotencyKey.split(':');
  const offset = parts.pop();
  const partition = parts.pop();
  const canonical = `${t}\n${parts.join(':')}\n${partition}\n${offset}\n${body}`;
  return `t=${t},v1=${createHmac('sha256', secret).update(canonical).digest('hex')}`;
}

/** Mensagem de grupo no formato padrão do Omni, com dados de terceiros que NÃO podem ser guardados. */
export function groupPayload(groupId: string, text: string, over: Record<string, unknown> = {}) {
  return {
    messageEventType: 'NEW_MESSAGE',
    message: {
      metadata: { from_me: false, middleware: 'Z_API_WHATSAPP' },
      sender: { identifier: '5531999990000', name: 'Fulano de Tal' },
      contents: [
        {
          type: 'TEXT',
          message: text,
          internal_information: {
            group_id: groupId,
            group_name: 'Ofertas Secretas',
            participant_lid: '9@lid',
          },
        },
      ],
      ...over,
    },
  };
}
