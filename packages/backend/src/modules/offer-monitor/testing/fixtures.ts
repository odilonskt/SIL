import { Monitor } from '../domain/monitor.types';

/** 12:00 em Brasília (dentro da janela padrão 8h-22h e fora do silêncio). */
export const NOON = new Date('2026-11-18T15:00:00Z');
/** 22:30 em Brasília: dentro do silêncio noturno do WhatsApp. */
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
