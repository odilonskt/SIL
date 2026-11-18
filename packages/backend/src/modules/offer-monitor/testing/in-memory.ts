import { BreakerResult } from '../domain/monitor-health';
import {
  AbuseLedger,
  AffiliateLinkGateway,
  AffiliateLinkResult,
  ConnectionGateway,
  DeliveryLedger,
  FactsLookup,
  IngestLimiter,
  ListingFetch,
  ListingFetcher,
  MonitorAudit,
  MonitorAuditAction,
  MonitorPolicySource,
  MonitorRepository,
  OfferFactsGateway,
  OfferPublisher,
  OfferRepository,
  OwnedConnection,
  PlanLimitsGateway,
  RiskConsent,
  ScanHostGate,
  StoreLinkFilter,
  WebhookEndpoint,
  WebhookEndpointRepository,
} from '../domain/monitor.ports';
import {
  DEFAULT_MONITOR_POLICY,
  DEFAULT_SCAN_POLICY,
  MonitorPolicy,
  ScanPolicy,
  SendCadencePolicy,
} from '../domain/monitor-policy';
import {
  DiscardReason,
  Monitor,
  MonitorStatus,
  NewMonitor,
  OfferStatus,
  OfferView,
  QueuedOfferRecord,
  SourceStatus,
} from '../domain/monitor.types';

/**
 * Fakes em memória das portas do monitor. Servem para testar os casos de uso de verdade (regra, ordem, escopo do
 * dono) sem banco, Redis nem rede. Cada fake reproduz o CONTRATO da porta, inclusive o escopo por dono.
 */

export const SEND_CADENCE: SendCadencePolicy = {
  quietStartHour: 22,
  quietEndHour: 7,
  minGapSeconds: 90,
  gapJitterSeconds: 60,
  hourlyCapPerChannel: 10,
};

export class FakePolicy extends MonitorPolicySource {
  constructor(
    private readonly overrides: Partial<MonitorPolicy> = {},
    private readonly scanOverrides: Partial<ScanPolicy> = {},
    private readonly sendOverrides: Partial<SendCadencePolicy> = {},
  ) {
    super();
  }
  monitor(): MonitorPolicy {
    return { ...DEFAULT_MONITOR_POLICY, ...this.overrides };
  }
  scan(): ScanPolicy {
    return { ...DEFAULT_SCAN_POLICY, ...this.scanOverrides };
  }
  send(): SendCadencePolicy {
    return { ...SEND_CADENCE, ...this.sendOverrides };
  }
}

export class FakeAudit extends MonitorAudit {
  readonly records: Array<{ action: MonitorAuditAction; entityId: string; userId: string }> = [];
  async record(action: MonitorAuditAction, entityId: string, userId: string): Promise<void> {
    this.records.push({ action, entityId, userId });
  }
  actions(): MonitorAuditAction[] {
    return this.records.map((r) => r.action);
  }
}

export class FakePlans extends PlanLimitsGateway {
  active = true;
  limits = { maxMonitors: 3, maxSources: 5 };
  async assertUserActive(): Promise<void> {
    if (!this.active) {
      throw new Error('conta inativa');
    }
  }
  async getMonitorLimits() {
    return this.limits;
  }
}

export class FakeConsent extends RiskConsent {
  accepted = true;
  async hasAccepted(): Promise<boolean> {
    return this.accepted;
  }
}

export class FakeConnections extends ConnectionGateway {
  private readonly rows = new Map<string, OwnedConnection & { userId: string }>();
  add(userId: string, connection: OwnedConnection): void {
    this.rows.set(connection.id, { ...connection, userId });
  }
  async findOwnedActive(userId: string, connectionId: string): Promise<OwnedConnection | null> {
    const row = this.rows.get(connectionId);
    return row && row.userId === userId
      ? { id: row.id, platform: row.platform, groupId: row.groupId }
      : null;
  }
}

export class FakeAbuseLedger extends AbuseLedger {
  strikes = new Map<string, number>();
  locked = new Set<string>();
  async addStrike(userId: string): Promise<number> {
    const next = (this.strikes.get(userId) ?? 0) + 1;
    this.strikes.set(userId, next);
    return next;
  }
  async lock(userId: string): Promise<void> {
    this.locked.add(userId);
  }
  async isLocked(userId: string): Promise<boolean> {
    return this.locked.has(userId);
  }
}

export class FakeMonitorRepo extends MonitorRepository {
  readonly monitors = new Map<string, Monitor>();
  readonly outcomes: Array<{ id: string; result: BreakerResult }> = [];
  private sequence = 0;
  /** Simula outra instância que já reivindicou o ciclo. */
  claimDenied = false;

  async create(input: NewMonitor): Promise<Monitor> {
    this.sequence += 1;
    const monitor: Monitor = {
      id: `m${this.sequence}`,
      userId: input.userId,
      name: input.name,
      status: 'ACTIVE',
      destinationConnectionId: input.destinationConnectionId,
      destinationPlatform: 'TELEGRAM',
      intervalSeconds: input.intervalSeconds,
      windowStartHour: input.windowStartHour,
      windowEndHour: input.windowEndHour,
      minDiscountPct: input.minDiscountPct,
      keywords: input.keywords,
      stores: input.stores,
      consecutiveFailures: 0,
      lastTickAt: null,
      createdAt: new Date('2026-11-18T12:00:00Z'),
      sources: input.sources.map((s, i) => ({
        id: `s${this.sequence}-${i}`,
        kind: s.kind,
        groupId: s.groupId ?? null,
        url: s.url ?? null,
        status: 'ACTIVE' as SourceStatus,
        lastError: null,
        lastRunAt: null,
      })),
    };
    this.monitors.set(monitor.id, monitor);
    return monitor;
  }
  async listByUser(userId: string) {
    return [...this.monitors.values()].filter((m) => m.userId === userId);
  }
  async findOwned(userId: string, id: string) {
    const m = this.monitors.get(id);
    return m && m.userId === userId ? m : null;
  }
  async countByUser(userId: string) {
    return (await this.listByUser(userId)).length;
  }
  async setStatus(userId: string, id: string, status: MonitorStatus) {
    const m = await this.findOwned(userId, id);
    if (!m) {
      return false;
    }
    m.status = status;
    if (status === 'ACTIVE') {
      m.consecutiveFailures = 0;
    }
    return true;
  }
  async remove(userId: string, id: string) {
    return (await this.findOwned(userId, id)) ? this.monitors.delete(id) : false;
  }
  async listActive(limit: number) {
    return [...this.monitors.values()].filter((m) => m.status === 'ACTIVE').slice(0, limit);
  }
  async claimTick(id: string, expected: Date | null, now: Date) {
    const m = this.monitors.get(id);
    if (
      !m ||
      this.claimDenied ||
      m.status !== 'ACTIVE' ||
      m.lastTickAt?.getTime() !== expected?.getTime()
    ) {
      return false;
    }
    m.lastTickAt = now;
    return true;
  }
  async recordOutcome(id: string, result: BreakerResult) {
    this.outcomes.push({ id, result });
    const m = this.monitors.get(id);
    if (m) {
      m.consecutiveFailures = result.consecutiveFailures;
      if (result.trip) {
        m.status = 'PAUSED_BY_GUARD';
      }
    }
  }
  async findByGroupSource(userId: string, groupId: string) {
    return [...this.monitors.values()].filter(
      (m) =>
        m.userId === userId &&
        m.status === 'ACTIVE' &&
        m.sources.some(
          (s) => s.kind === 'WHATSAPP_GROUP' && s.groupId === groupId && s.status === 'ACTIVE',
        ),
    );
  }
  async listDueScanSources(before: Date, limit: number) {
    const due: Array<{ monitor: Monitor; sourceId: string; url: string }> = [];
    for (const monitor of this.monitors.values()) {
      for (const s of monitor.sources) {
        const isDue = s.lastRunAt === null || s.lastRunAt < before;
        if (
          monitor.status === 'ACTIVE' &&
          s.kind === 'PAGE_SCAN' &&
          s.status === 'ACTIVE' &&
          s.url &&
          isDue
        ) {
          due.push({ monitor, sourceId: s.id, url: s.url });
        }
      }
    }
    return due.slice(0, limit);
  }
  async updateSource(
    sourceId: string,
    patch: { status?: SourceStatus; lastError?: string | null; lastRunAt?: Date },
  ) {
    for (const monitor of this.monitors.values()) {
      const source = monitor.sources.find((s) => s.id === sourceId);
      if (source) {
        if (patch.status !== undefined) source.status = patch.status;
        if (patch.lastError !== undefined) source.lastError = patch.lastError;
        if (patch.lastRunAt !== undefined) source.lastRunAt = patch.lastRunAt;
      }
    }
  }
}

interface StoredOffer extends QueuedOfferRecord {
  monitorId: string;
  dedupeHash: string;
  status: OfferStatus;
  discardReason: DiscardReason | null;
  salesPostId: string | null;
  publishedAt: Date | null;
}

export class FakeOfferRepo extends OfferRepository {
  readonly offers: StoredOffer[] = [];
  private sequence = 0;
  /** Relógio do fake: quem testa avança para controlar `createdAt`. */
  clock = new Date('2026-11-18T12:00:00Z');

  async latestSeenAt(monitorId: string, dedupeHash: string) {
    const seen = this.offers
      .filter(
        (o) => o.monitorId === monitorId && o.dedupeHash === dedupeHash && o.status !== 'DISCARDED',
      )
      .map((o) => o.createdAt.getTime());
    return seen.length ? new Date(Math.max(...seen)) : null;
  }
  async enqueue(monitorId: string, offer: { dedupeHash: string; url: string; expiresAt: Date }) {
    this.sequence += 1;
    this.offers.push({
      id: `o${this.sequence}`,
      monitorId,
      dedupeHash: offer.dedupeHash,
      url: offer.url,
      expiresAt: offer.expiresAt,
      createdAt: new Date(this.clock.getTime() + this.sequence),
      status: 'QUEUED',
      discardReason: null,
      salesPostId: null,
      publishedAt: null,
    });
  }
  async listQueued(monitorId: string): Promise<QueuedOfferRecord[]> {
    return this.offers.filter((o) => o.monitorId === monitorId && o.status === 'QUEUED');
  }
  async discard(ids: readonly string[], reason: DiscardReason) {
    for (const o of this.offers) {
      if (ids.includes(o.id) && o.status === 'QUEUED') {
        o.status = 'DISCARDED';
        o.discardReason = reason;
      }
    }
  }
  async markPublished(id: string, salesPostId: string, at: Date) {
    const o = this.offers.find((x) => x.id === id && x.status === 'QUEUED');
    if (o) {
      o.status = 'PUBLISHED';
      o.salesPostId = salesPostId;
      o.publishedAt = at;
    }
  }
  async listRecent(monitorId: string, limit: number): Promise<OfferView[]> {
    return this.offers.filter((o) => o.monitorId === monitorId).slice(-limit);
  }
  async countByStatus(monitorId: string) {
    const counts: Record<string, number> = {};
    for (const o of this.offers.filter((x) => x.monitorId === monitorId)) {
      counts[o.status] = (counts[o.status] ?? 0) + 1;
    }
    return counts;
  }
  async deleteOlderThan(cutoff: Date) {
    const before = this.offers.length;
    this.offers.splice(0, this.offers.length, ...this.offers.filter((o) => o.createdAt >= cutoff));
    return before - this.offers.length;
  }
  byStatus(status: OfferStatus) {
    return this.offers.filter((o) => o.status === status);
  }
}

export class FakeEndpoints extends WebhookEndpointRepository {
  readonly rows = new Map<string, WebhookEndpoint & { createdAt: Date }>();
  add(endpoint: WebhookEndpoint): void {
    this.rows.set(endpoint.id, { ...endpoint, createdAt: new Date('2026-11-18T12:00:00Z') });
  }
  async findById(id: string) {
    return this.rows.get(id) ?? null;
  }
  async findByUser(userId: string) {
    const row = [...this.rows.values()].find((r) => r.userId === userId);
    return row ? { id: row.id, createdAt: row.createdAt } : null;
  }
  async upsert(userId: string, signingSecret: string) {
    const existing = [...this.rows.values()].find((r) => r.userId === userId);
    const id = existing?.id ?? `ep-${userId}`;
    this.add({ id, userId, signingSecret });
    return { id };
  }
}

export class FakeDeliveryLedger extends DeliveryLedger {
  readonly seen = new Set<string>();
  async claim(id: string) {
    if (this.seen.has(id)) return false;
    this.seen.add(id);
    return true;
  }
  async release(id: string) {
    this.seen.delete(id);
  }
}

export class FakeIngestLimiter extends IngestLimiter {
  allowed = true;
  async allow() {
    return this.allowed;
  }
}

export class FakeFilter extends StoreLinkFilter {
  isCandidate(url: string): boolean {
    return /^https:\/\/(shope\.ee|loja\.com|www\.amazon\.com\.br)\//.test(url);
  }
}

export class FakeFacts extends OfferFactsGateway {
  readonly lookups: string[] = [];
  next: (url: string) => FactsLookup = (url) => ({
    ok: true,
    productUrl: url,
    facts: { marketplace: 'SHOPEE', title: 'Fone Bluetooth', price: 70, originalPrice: 100 },
  });
  async lookup(url: string) {
    this.lookups.push(url);
    return this.next(url);
  }
}

export class FakeLinks extends AffiliateLinkGateway {
  readonly requested: Array<{ userId: string; marketplace: string; productUrl: string }> = [];
  next: AffiliateLinkResult = {
    ok: true,
    affiliateLinkId: 'al1',
    shortUrl: 'https://sil.app/r/al1',
  };
  async create(userId: string, marketplace: string, productUrl: string) {
    this.requested.push({ userId, marketplace, productUrl });
    return this.next;
  }
}

export class FakePublisher extends OfferPublisher {
  readonly published: Array<{
    userId: string;
    post: {
      destinationConnectionId: string;
      text: string;
      imageUrl?: string;
      affiliateLinkId: string;
    };
  }> = [];
  error: Error | null = null;
  async publish(
    userId: string,
    post: {
      destinationConnectionId: string;
      text: string;
      imageUrl?: string;
      affiliateLinkId: string;
    },
  ) {
    if (this.error) {
      throw this.error;
    }
    this.published.push({ userId, post });
    return { salesPostId: `sp${this.published.length}` };
  }
}

export class FakeFetcher extends ListingFetcher {
  readonly fetched: string[] = [];
  next: (url: string) => ListingFetch = () => ({ ok: true, urls: [] });
  async fetchLinks(url: string) {
    this.fetched.push(url);
    return this.next(url);
  }
}

export class FakeHostGate extends ScanHostGate {
  readonly taken = new Set<string>();
  async acquire(host: string) {
    if (this.taken.has(host)) return false;
    this.taken.add(host);
    return true;
  }
}
