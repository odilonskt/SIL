import { brazilHour } from './clock';

/**
 * Política do monitor: regras PURAS (sem Redis, sem banco, sem relógio global). Os números têm o porquê em
 * docs/MIGRACAO_MONITOR.md e no `design.md` da change `add-offer-monitor`. Os limites de ENVIO continuam sendo os da
 * Z-API (`send-policy.ts`); aqui só se derivam deles, nunca se duplicam.
 */
export interface MonitorPolicy {
  /** Piso do intervalo quando o destino NÃO é WhatsApp (Telegram, Discord): evita inundar o grupo. */
  minIntervalSeconds: number;
  /** Ofertas esperando vez, por monitor. Ao encher, a mais antiga é descartada. */
  queueMax: number;
  /** Validade de uma oferta na fila: promoção velha não vira post tarde. */
  offerTtlMinutes: number;
  /** A mesma oferta não sai de novo no mesmo destino dentro desta janela. */
  dedupeHours: number;
  /** Falhas de envio seguidas que pausam o monitor (disjuntor). */
  breakerThreshold: number;
  /** Violações de limite do usuário, na janela, que disparam o bloqueio temporário. */
  abuseStrikes: number;
  abuseWindowMinutes: number;
  lockoutMinutes: number;
  /** Mensagens de grupo processadas por minuto e por grupo; o excesso é ignorado. */
  ingestPerMinute: number;
  maxSourceGroups: number;
  maxScanUrls: number;
  /** Mensagens do webhook com relógio mais distante que isto são recusadas (anti-replay). */
  webhookToleranceSeconds: number;
  /** Ofertas (só URL e hash) mais velhas que isto são apagadas. */
  offerRetentionDays: number;
}

export const DEFAULT_MONITOR_POLICY: MonitorPolicy = {
  minIntervalSeconds: 300,
  queueMax: 20,
  offerTtlMinutes: 120,
  dedupeHours: 24,
  breakerThreshold: 3,
  abuseStrikes: 5,
  abuseWindowMinutes: 60,
  lockoutMinutes: 60,
  ingestPerMinute: 30,
  maxSourceGroups: 3,
  maxScanUrls: 5,
  webhookToleranceSeconds: 300,
  offerRetentionDays: 30,
};

/** Limites do scanner de páginas de listagem. Nunca baixa página de produto de loja. */
export interface ScanPolicy {
  /** Intervalo mínimo entre duas leituras da MESMA página. */
  minIntervalMinutes: number;
  /** Intervalo mínimo entre duas leituras do MESMO site, de qualquer usuário (não martelar o host). */
  hostGapSeconds: number;
  maxBytes: number;
  maxLinksPerPage: number;
}

export const DEFAULT_SCAN_POLICY: ScanPolicy = {
  minIntervalMinutes: 15,
  hostGapSeconds: 60,
  maxBytes: 2_000_000,
  maxLinksPerPage: 50,
};

/**
 * Cadência de envio do canal de destino, no formato que o monitor precisa (silêncio noturno, intervalo mínimo com
 * variação, teto por hora). Hoje vem da política da Z-API (`ZapiSendPolicy` é compatível por estrutura); numa extração,
 * vem da API do serviço de envio. O monitor nunca decide esses números: só deriva o piso do intervalo deles.
 */
export interface SendCadencePolicy {
  /** Início inclusivo e fim exclusivo, no horário de Brasília (22 → 7 atravessa a meia-noite). */
  quietStartHour: number;
  quietEndHour: number;
  minGapSeconds: number;
  gapJitterSeconds: number;
  hourlyCapPerChannel: number;
}

export type DestinationKind = 'WHATSAPP' | 'OTHER';

/** Plataforma de destino que passa pela política de envio da Z-API. */
export const WHATSAPP_ZAPI_PLATFORM = 'WHATSAPP_ZAPI';

export const destinationKindOf = (platform: string): DestinationKind =>
  platform === WHATSAPP_ZAPI_PLATFORM ? 'WHATSAPP' : 'OTHER';

/**
 * Menor intervalo aceito para o monitor. Para WhatsApp (Z-API) vem da política de envio do canal: o maior entre o
 * intervalo mínimo + variação máxima e o espaçamento que respeita o teto por hora. Com os padrões
 * (90 s + 60 s e 10/h) é max(150, 360) = 360 s. Sem isso, "a cada 5 min" (12/h) estouraria o teto de 10/h.
 */
export function intervalFloorSeconds(
  destination: DestinationKind,
  send: SendCadencePolicy,
  policy: MonitorPolicy,
): number {
  if (destination === 'OTHER') {
    return policy.minIntervalSeconds;
  }
  const byGap = send.minGapSeconds + send.gapJitterSeconds;
  const byHourlyCap = Math.ceil(3600 / send.hourlyCapPerChannel);
  return Math.max(byGap, byHourlyCap);
}

export type IntervalCheck = { ok: true } | { ok: false; floorSeconds: number };

export function checkInterval(requestedSeconds: number, floorSeconds: number): IntervalCheck {
  return Number.isInteger(requestedSeconds) && requestedSeconds >= floorSeconds
    ? { ok: true }
    : { ok: false, floorSeconds };
}

/**
 * A hora (0-23, Brasília) está na janela do usuário? Início inclusive, fim exclusive; início > fim atravessa a
 * meia-noite; início = fim vale o dia todo (o silêncio noturno ainda corta por cima, em `canPublishAt`).
 */
export function isInsideWindow(hour: number, startHour: number, endHour: number): boolean {
  if (startHour === endHour) {
    return true;
  }
  return startHour < endHour
    ? hour >= startHour && hour < endHour
    : hour >= startHour || hour < endHour;
}

/** Silêncio noturno: início = fim significa "sem silêncio". */
export function isQuietHour(hour: number, send: SendCadencePolicy): boolean {
  return (
    send.quietStartHour !== send.quietEndHour &&
    isInsideWindow(hour, send.quietStartHour, send.quietEndHour)
  );
}

export type PublishHold = 'OUTSIDE_WINDOW' | 'QUIET_HOURS';

/**
 * Pode publicar nesta hora? A janela escolhida pelo usuário é cortada pelo silêncio noturno quando o destino é
 * WhatsApp (o envio da Z-API recusaria de qualquer forma; decidir aqui poupa trabalho e evita fila inútil).
 */
export function publishHold(
  now: Date,
  window: { startHour: number; endHour: number },
  destination: DestinationKind,
  send: SendCadencePolicy,
): PublishHold | null {
  const hour = brazilHour(now);
  if (!isInsideWindow(hour, window.startHour, window.endHour)) {
    return 'OUTSIDE_WINDOW';
  }
  if (destination === 'WHATSAPP' && isQuietHour(hour, send)) {
    return 'QUIET_HOURS';
  }
  return null;
}

/** Passou tempo suficiente desde o último ciclo? `null` = nunca rodou. */
export function isTickDue(lastTickAt: Date | null, intervalSeconds: number, now: Date): boolean {
  return lastTickAt === null || now.getTime() - lastTickAt.getTime() >= intervalSeconds * 1000;
}
