import { GroupMessage } from './group-message';
import { BreakerResult } from './monitor-health';
import { MonitorPolicy, ScanPolicy, SendCadencePolicy } from './monitor-policy';
import {
  DiscardReason,
  Monitor,
  MonitorStatus,
  NewMonitor,
  OfferFacts,
  OfferView,
  QueuedOfferRecord,
  SourceStatus,
} from './monitor.types';

/**
 * Portas do domínio do monitor. Classes abstratas servem de token de injeção do Nest e cada uma tem UMA implementação
 * em `infrastructure/`. Trocar a fonte de mensagens de grupo, o scanner por busca oficial de ofertas, ou o Prisma por outro
 * banco é escrever outro adaptador (docs/MIGRACAO_MONITOR.md), sem tocar em política nem em casos de uso.
 */

export abstract class MonitorRepository {
  /** Cria o monitor e as fontes numa transação, com auditoria. */
  abstract create(input: NewMonitor): Promise<Monitor>;
  abstract listByUser(userId: string): Promise<Monitor[]>;
  /** `null` quando o monitor não existe para este usuário (404, sem revelar que é de outro). */
  abstract findOwned(userId: string, id: string): Promise<Monitor | null>;
  abstract countByUser(userId: string): Promise<number>;
  /** Retomar (`ACTIVE`) zera as falhas seguidas. `false` se não for do usuário. */
  abstract setStatus(userId: string, id: string, status: MonitorStatus): Promise<boolean>;
  abstract remove(userId: string, id: string): Promise<boolean>;
  /** Monitores `ACTIVE`, do que rodou há mais tempo para o mais recente. Uso do agendador. */
  abstract listActive(limit: number): Promise<Monitor[]>;
  /** Trava otimista: só uma instância ganha o ciclo. `true` = este processo ficou com ele. */
  abstract claimTick(id: string, expectedLastTickAt: Date | null, now: Date): Promise<boolean>;
  abstract recordOutcome(id: string, result: BreakerResult): Promise<void>;
  /**
   * Monitores ATIVOS do usuário que têm este grupo como fonte (a mesma conta pode ter vários). O grupo é comparado
   * por `isSameGroup`, então monitores salvos com o id antigo (`…-group`) continuam valendo.
   */
  abstract findByGroupSource(userId: string, groupId: string): Promise<Monitor[]>;
  /** Ids dos grupos-fonte de monitores ATIVOS do usuário (vazio = não há o que escutar). */
  abstract listActiveGroupIds(userId: string): Promise<string[]>;
  /** Usuários com ao menos um monitor ATIVO com fonte de grupo, para retomar a escuta ao subir. */
  abstract listUsersWithActiveGroups(limit: number): Promise<string[]>;
  /** Fontes de página ativas e vencidas (`lastRunAt` anterior a `before`), com o monitor dono. */
  abstract listDueScanSources(
    before: Date,
    limit: number,
  ): Promise<Array<{ monitor: Monitor; sourceId: string; url: string }>>;
  abstract updateSource(
    sourceId: string,
    patch: { status?: SourceStatus; lastError?: string | null; lastRunAt?: Date },
  ): Promise<void>;
}

export abstract class OfferRepository {
  /** Quando a mesma oferta entrou na fila ou saiu pela última vez; `null` se nunca. */
  abstract latestSeenAt(monitorId: string, dedupeHash: string): Promise<Date | null>;
  abstract enqueue(
    monitorId: string,
    offer: { dedupeHash: string; url: string; expiresAt: Date },
  ): Promise<void>;
  abstract listQueued(monitorId: string): Promise<QueuedOfferRecord[]>;
  abstract discard(ids: readonly string[], reason: DiscardReason): Promise<void>;
  abstract markPublished(id: string, salesPostId: string, at: Date): Promise<void>;
  abstract listRecent(monitorId: string, limit: number): Promise<OfferView[]>;
  abstract countByStatus(monitorId: string, since: Date): Promise<Record<string, number>>;
  /** Retenção: apaga o que é mais velho que a data. Devolve quantas linhas saíram. */
  abstract deleteOlderThan(cutoff: Date): Promise<number>;
}

/** Dados oficiais do produto, pelo provider da loja. Nunca raspa a página da loja. */
export type FactsLookup =
  /** `productUrl` é a URL FINAL do produto (link encurtado já resolvido): é ela que vira link de afiliado. */
  | { ok: true; facts: OfferFacts; productUrl: string }
  | {
      ok: false;
      reason: Extract<DiscardReason, 'INVALID_URL' | 'UNSUPPORTED_STORE' | 'PRODUCT_UNAVAILABLE'>;
    };

export abstract class OfferFactsGateway {
  /** `userId`: dono do monitor; a credencial da loja é a dele (BR-MKT-002). */
  abstract lookup(url: string, userId: string): Promise<FactsLookup>;
}

export type AffiliateLinkResult =
  | { ok: true; affiliateLinkId: string; shortUrl: string }
  | { ok: false; reason: Extract<DiscardReason, 'NO_AFFILIATE_LINK' | 'PLAN_LIMIT'> };

export abstract class AffiliateLinkGateway {
  abstract create(
    userId: string,
    marketplace: string,
    productUrl: string,
  ): Promise<AffiliateLinkResult>;
}

/** O fluxo de posts recusou por ritmo (ex.: 429 de cadência): a oferta continua na fila e NÃO conta como falha. */
export class PublishHeldError extends Error {
  constructor() {
    super('Publicação adiada pelo ritmo do canal');
    this.name = 'PublishHeldError';
  }
}

/** Publica pelo fluxo normal de posts (cota, fila, retry, silêncio e teto do WhatsApp valem como sempre). */
export abstract class OfferPublisher {
  abstract publish(
    userId: string,
    post: {
      destinationConnectionId: string;
      text: string;
      imageUrl?: string;
      affiliateLinkId: string;
    },
  ): Promise<{ salesPostId: string }>;
}

export type ListingFetch =
  | { ok: true; urls: string[] }
  | {
      ok: false;
      reason: 'ROBOTS_DISALLOW' | 'BLOCKED' | 'HTTP_ERROR' | 'UNSAFE_URL' | 'TOO_LARGE';
    };

/** Lê uma página de LISTAGEM (HTML, RSS, Atom, sitemap) e devolve só os links. Nunca contorna bloqueio. */
export abstract class ListingFetcher {
  abstract fetchLinks(pageUrl: string, maxUrls: number): Promise<ListingFetch>;
}

/** Descobre a loja de um link encurtado seguindo redirects (sem baixar a página final). */
export abstract class ShortLinkResolver {
  abstract resolve(url: string): Promise<string | null>;
}

/** Recebe a mensagem de grupo já reduzida (nada do remetente). */
export type GroupMessageHandler = (message: GroupMessage) => Promise<void>;

/**
 * Fonte das mensagens de grupo (hoje a sessão Baileys do usuário). O adaptador só repassa `GroupMessage` dos grupos
 * pedidos em `listen`; ambos os métodos são idempotentes e `stop` libera tudo o que `listen` guardou.
 */
export abstract class GroupMessageSource {
  abstract subscribe(handler: GroupMessageHandler): void;
  /** Avisa quando a sessão de um usuário passa a estar conectada (inclusive depois de o monitor já existir). */
  abstract onReady(handler: (userId: string) => void): void;
  /** Começa (ou atualiza) a escuta dos grupos do usuário. `false` se a sessão não está conectada. */
  abstract listen(userId: string, groupIds: readonly string[]): Promise<boolean>;
  abstract stop(userId: string): void;
}

/** Contador de violações e bloqueio temporário por usuário (estado derivado, sem coluna no banco). */
export abstract class AbuseLedger {
  /** Soma uma violação na janela e devolve o total. */
  abstract addStrike(userId: string, windowSeconds: number): Promise<number>;
  abstract lock(userId: string, seconds: number): Promise<void>;
  abstract isLocked(userId: string): Promise<boolean>;
}

/** Taxa de ingestão por grupo. `true` = dentro do limite. */
export abstract class IngestLimiter {
  abstract allow(userId: string, groupId: string, perMinute: number): Promise<boolean>;
}

/** Este link é candidato a oferta (loja suportada ou encurtador conhecido)? Barra navegação, vídeo, rede social. */
export abstract class StoreLinkFilter {
  abstract isCandidate(url: string): boolean;
}

/** Espaça as leituras do mesmo site entre todos os usuários e instâncias. `true` = pode ler agora. */
export abstract class ScanHostGate {
  abstract acquire(host: string, gapSeconds: number): Promise<boolean>;
}

/** Termo de risco do WhatsApp aceito? Obrigatório antes de ler grupo de WhatsApp. */
export abstract class RiskConsent {
  abstract hasAccepted(userId: string): Promise<boolean>;
}

export interface OwnedConnection {
  id: string;
  platform: string;
  /** Id do grupo quando o destino é um grupo de WhatsApp; usado para recusar origem igual ao destino (laço). */
  groupId: string | null;
}

/** Conexão (destino) do usuário, sempre escopada pelo dono: de outro usuário é `null` (404). */
export abstract class ConnectionGateway {
  abstract findOwnedActive(userId: string, connectionId: string): Promise<OwnedConnection | null>;
}

export type MonitorAuditAction =
  | 'MONITOR_CREATED'
  | 'MONITOR_RISK_ACCEPTED'
  | 'MONITOR_DELETED'
  | 'MONITOR_PAUSED'
  | 'MONITOR_RESUMED'
  | 'MONITOR_PAUSED_BY_GUARD'
  | 'MONITOR_LOCKED_OUT';

/** Trilha de auditoria. Nunca recebe URL, segredo nem texto de terceiros: só ação, entidade e quem. */
export abstract class MonitorAudit {
  abstract record(action: MonitorAuditAction, entityId: string, userId: string): Promise<void>;
}

/** Limites vigentes (ambiente + padrões do domínio). Uma fonte só, para os casos de uso não lerem ConfigService. */
export abstract class MonitorPolicySource {
  abstract monitor(): MonitorPolicy;
  abstract scan(): ScanPolicy;
  /** Cadência de envio do destino: dela sai o piso do intervalo para destino WhatsApp. */
  abstract send(): SendCadencePolicy;
}

/** Plano e conta do usuário. Hoje o `PlanAccessService` do monolito; numa extração, uma chamada ao serviço de planos. */
export abstract class PlanLimitsGateway {
  /** Lança 403/404 se a conta não puder usar a plataforma. */
  abstract assertUserActive(userId: string): Promise<void>;
  /** Tetos do plano. 0 = o plano não inclui (nunca "sem limite"). */
  abstract getMonitorLimits(userId: string): Promise<{ maxMonitors: number; maxSources: number }>;
}
