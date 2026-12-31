import { QueuedOffer } from './offer-queue';

/**
 * Linguagem do domínio do monitor de ofertas. Sem Prisma e sem Nest: os repositórios (infrastructure) traduzem o
 * banco para estes tipos. Docs: docs/MIGRACAO_MONITOR.md.
 */
export type MonitorStatus = 'ACTIVE' | 'PAUSED' | 'PAUSED_BY_GUARD';
export type SourceKind = 'WHATSAPP_GROUP' | 'PAGE_SCAN';
export type SourceStatus = 'ACTIVE' | 'BLOCKED_BY_SITE' | 'DISABLED';
export type OfferStatus = 'QUEUED' | 'PUBLISHED' | 'DISCARDED';

/** Motivo fixo de descarte: nunca texto de terceiros. */
export type DiscardReason =
  | 'EXPIRED'
  | 'QUEUE_FULL'
  | 'INVALID_URL'
  | 'UNSUPPORTED_STORE'
  | 'STORE_NOT_ACCEPTED'
  | 'NO_KEYWORD_MATCH'
  | 'BELOW_MIN_DISCOUNT'
  | 'PRODUCT_UNAVAILABLE'
  | 'NO_AFFILIATE_LINK'
  | 'PLAN_LIMIT';

export interface MonitorSource {
  id: string;
  kind: SourceKind;
  /** WHATSAPP_GROUP: id do grupo (`…@g.us`). */
  groupId: string | null;
  /** PAGE_SCAN: URL da página de listagem. */
  url: string | null;
  status: SourceStatus;
  lastError: string | null;
  lastRunAt: Date | null;
}

export interface Monitor {
  id: string;
  userId: string;
  name: string;
  status: MonitorStatus;
  destinationConnectionId: string;
  /** Plataforma do destino (SocialPlatform como texto): decide o piso do intervalo e o silêncio noturno. */
  destinationPlatform: string;
  intervalSeconds: number;
  windowStartHour: number;
  windowEndHour: number;
  minDiscountPct: number;
  keywords: string[];
  stores: string[];
  consecutiveFailures: number;
  lastTickAt: Date | null;
  createdAt: Date;
  sources: MonitorSource[];
}

export interface NewMonitorSource {
  kind: SourceKind;
  groupId?: string;
  url?: string;
}

export interface NewMonitor {
  userId: string;
  name: string;
  destinationConnectionId: string;
  intervalSeconds: number;
  windowStartHour: number;
  windowEndHour: number;
  minDiscountPct: number;
  keywords: string[];
  stores: string[];
  sources: NewMonitorSource[];
}

export interface QueuedOfferRecord extends QueuedOffer {
  url: string;
}

export interface OfferView {
  id: string;
  url: string;
  status: OfferStatus;
  discardReason: string | null;
  salesPostId: string | null;
  createdAt: Date;
  publishedAt: Date | null;
}

/** Dados oficiais do produto, vindos do provider da loja (nunca da página da loja). */
export interface OfferFacts {
  marketplace: string;
  title: string;
  price?: number;
  /** Informado pela loja: serve ao filtro do monitor, nunca ao texto. */
  originalPrice?: number;
  /** Conferido no histórico próprio (BR-CONT-013): o único "de" que sai no post. */
  verifiedOriginalPrice?: number;
  currency?: string;
  imageUrl?: string;
}

export interface OfferFilters {
  /** Vazio = qualquer loja com provider. */
  stores: readonly string[];
  /** Vazio = qualquer produto. */
  keywords: readonly string[];
  minDiscountPct: number;
}
