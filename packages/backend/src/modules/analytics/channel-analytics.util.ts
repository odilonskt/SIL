import { ChannelAnalyticsPeriod } from './dto/channel-analytics-query.dto';

/** Amostra mínima para a API marcar uma correlação como `sufficient` (sugestão da spec, a confirmar). */
export const MIN_SAMPLE = 30;

/** Teto de cliques lidos por consulta; passando disso a resposta traz `truncated: true`. */
export const MAX_CLICK_ROWS = 100_000;

const DAY_MS = 24 * 60 * 60 * 1000;

/** weekly = últimos 7 dias; monthly = últimos 30 dias (premissa da spec, pergunta aberta 6). */
export function periodDays(period: ChannelAnalyticsPeriod): number {
  return period === 'monthly' ? 30 : 7;
}

export function periodStart(period: ChannelAnalyticsPeriod, now: Date = new Date()): Date {
  return new Date(now.getTime() - periodDays(period) * DAY_MS);
}

export type DeviceKind = 'mobile' | 'desktop' | 'tablet' | 'other';

/**
 * Dispositivo a partir do userAgent, por substring. Só serve para agregado: o userAgent cru nunca sai da API.
 * Tablet vem antes de mobile (iPad e Android sem "Mobile" são tablets).
 */
export function classifyDevice(userAgent?: string | null): DeviceKind {
  if (!userAgent) return 'other';
  const ua = userAgent.toLowerCase();
  if (/ipad|tablet|kindle|silk/.test(ua) || (/android/.test(ua) && !/mobile/.test(ua))) {
    return 'tablet';
  }
  if (/mobi|iphone|ipod|android/.test(ua)) return 'mobile';
  if (/windows|macintosh|x11|linux|cros/.test(ua)) return 'desktop';
  return 'other';
}

/** Navegador pelo userAgent. A ordem importa: Edge/Opera/Samsung também dizem "Chrome", e Chrome diz "Safari". */
export function classifyBrowser(userAgent?: string | null): string {
  if (!userAgent) return 'Other';
  const ua = userAgent.toLowerCase();
  if (/edg(e|a|ios)?\//.test(ua)) return 'Edge';
  if (/opr\/|opera/.test(ua)) return 'Opera';
  if (/samsungbrowser/.test(ua)) return 'Samsung Internet';
  if (/firefox|fxios/.test(ua)) return 'Firefox';
  if (/chrome|crios/.test(ua)) return 'Chrome';
  if (/safari/.test(ua)) return 'Safari';
  return 'Other';
}
