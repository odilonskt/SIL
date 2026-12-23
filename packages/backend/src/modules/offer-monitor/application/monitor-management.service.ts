import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EgressBlockedError, assertSafeEgressUrl } from '../../shared/http/egress-guard';
import { isSameGroup, isValidGroupId } from '../domain/group-id';
import {
  ConnectionGateway,
  MonitorAudit,
  OwnedConnection,
  PlanLimitsGateway,
  MonitorPolicySource,
  MonitorRepository,
  OfferRepository,
  RiskConsent,
} from '../domain/monitor.ports';
import { checkInterval, destinationKindOf, publishHold } from '../domain/monitor-policy';
import { Monitor, MonitorStatus, NewMonitor, NewMonitorSource } from '../domain/monitor.types';
import { AbuseGuardService } from './abuse-guard.service';
import { GroupListeningService } from './group-listening.service';
import { MonitorLimitsService } from './monitor-limits.service';

export type CreateMonitorInput = Omit<NewMonitor, 'userId'> & { acceptedRisk?: boolean };

const RECENT_OFFERS = 20;
const DASHBOARD_WINDOW_HOURS = 24;

/**
 * Casos de uso do dono sobre os próprios monitores. Tudo é escopado por `userId` (do token): monitor, destino ou
 * vaga de outro usuário responde 404, igual a inexistente. A criação valida na ordem: bloqueio, plano, destino,
 * intervalo (piso anti-banimento), fontes e termo de risco.
 */
@Injectable()
export class MonitorManagementService {
  constructor(
    private readonly monitors: MonitorRepository,
    private readonly offers: OfferRepository,
    private readonly connections: ConnectionGateway,
    private readonly consent: RiskConsent,
    private readonly plans: PlanLimitsGateway,
    private readonly limits: MonitorLimitsService,
    private readonly abuse: AbuseGuardService,
    private readonly audit: MonitorAudit,
    private readonly policy: MonitorPolicySource,
    private readonly listening: GroupListeningService,
  ) {}

  async create(userId: string, input: CreateMonitorInput): Promise<Monitor> {
    await this.abuse.assertNotLockedOut(userId);
    await this.plans.assertUserActive(userId);
    await this.assertPlanAllows(userId, input.sources.length);

    const destination = await this.connections.findOwnedActive(
      userId,
      input.destinationConnectionId,
    );
    if (destination === null) {
      throw new NotFoundException('Destino não encontrado');
    }
    await this.assertInterval(userId, destination, input.intervalSeconds);
    const { acceptedRisk, ...data } = input;
    // Opt-in por monitor (banimento, termos das lojas e sites, LGPD): a tela pede, o servidor exige.
    if (acceptedRisk !== true) {
      throw new BadRequestException('Aceite os riscos deste monitor antes de criá-lo');
    }
    const sources = await this.validateSources(userId, destination, data.sources);

    const created = await this.monitors.create({ ...data, userId, sources });
    await this.audit.record('MONITOR_CREATED', created.id, userId);
    await this.audit.record('MONITOR_RISK_ACCEPTED', created.id, userId);
    this.listening.refresh(userId);
    return created;
  }

  list(userId: string): Promise<Monitor[]> {
    return this.monitors.listByUser(userId);
  }

  async get(userId: string, id: string): Promise<Monitor> {
    const monitor = await this.monitors.findOwned(userId, id);
    if (monitor === null) {
      throw new NotFoundException('Monitor não encontrado');
    }
    return monitor;
  }

  async pause(userId: string, id: string): Promise<void> {
    await this.changeStatus(userId, id, 'PAUSED', 'MONITOR_PAUSED');
  }

  /** Retomar também tira do disjuntor (`PAUSED_BY_GUARD`) e zera as falhas seguidas. */
  async resume(userId: string, id: string): Promise<void> {
    await this.abuse.assertNotLockedOut(userId);
    await this.changeStatus(userId, id, 'ACTIVE', 'MONITOR_RESUMED');
  }

  async remove(userId: string, id: string): Promise<void> {
    if (!(await this.monitors.remove(userId, id))) {
      throw new NotFoundException('Monitor não encontrado');
    }
    await this.audit.record('MONITOR_DELETED', id, userId);
    this.listening.refresh(userId);
  }

  /** Estado, contagens das últimas 24 h e as ofertas recentes com o motivo de cada descarte. */
  async dashboard(userId: string, id: string, now: Date = new Date()) {
    const monitor = await this.get(userId, id);
    const since = new Date(now.getTime() - DASHBOARD_WINDOW_HOURS * 3_600_000);
    const [counts, recent] = await Promise.all([
      this.offers.countByStatus(id, since),
      this.offers.listRecent(id, RECENT_OFFERS),
    ]);
    const hold = publishHold(
      now,
      { startHour: monitor.windowStartHour, endHour: monitor.windowEndHour },
      destinationKindOf(monitor.destinationPlatform),
      this.policy.send(),
    );
    return { monitor, last24h: counts, currentHold: hold, recentOffers: recent };
  }

  private async changeStatus(
    userId: string,
    id: string,
    status: MonitorStatus,
    action: 'MONITOR_PAUSED' | 'MONITOR_RESUMED',
  ): Promise<void> {
    if (!(await this.monitors.setStatus(userId, id, status))) {
      throw new NotFoundException('Monitor não encontrado');
    }
    await this.audit.record(action, id, userId);
    this.listening.refresh(userId);
  }

  private async assertPlanAllows(userId: string, sourceCount: number): Promise<void> {
    const plan = await this.plans.getMonitorLimits(userId);
    if (plan.maxMonitors <= 0) {
      throw new ForbiddenException('Seu plano não inclui o monitor de ofertas');
    }
    if ((await this.monitors.countByUser(userId)) >= plan.maxMonitors) {
      throw new ForbiddenException('Você atingiu o limite de monitores do seu plano');
    }
    if (sourceCount > plan.maxSources) {
      throw new ForbiddenException('Fontes demais para o seu plano');
    }
  }

  private async assertInterval(userId: string, destination: OwnedConnection, seconds: number) {
    const floor = this.limits.floorFor(destinationKindOf(destination.platform));
    const check = checkInterval(seconds, floor);
    if (check.ok === false) {
      // Tentar abaixo do piso é a violação que o bloqueio temporário conta (limite anti-banimento).
      await this.abuse.recordViolation(userId);
      throw new BadRequestException(
        `Intervalo abaixo do mínimo de ${check.floorSeconds} segundos para proteger o seu número de banimento`,
      );
    }
  }

  private async validateSources(
    userId: string,
    destination: OwnedConnection,
    sources: readonly NewMonitorSource[],
  ): Promise<NewMonitorSource[]> {
    const policy = this.policy.monitor();
    if (sources.length === 0) {
      throw new BadRequestException('Informe ao menos uma fonte');
    }
    const groups = sources.filter((s) => s.kind === 'WHATSAPP_GROUP');
    const pages = sources.filter((s) => s.kind === 'PAGE_SCAN');
    if (groups.length > policy.maxSourceGroups || pages.length > policy.maxScanUrls) {
      throw new ForbiddenException('Fontes demais para um monitor');
    }
    if (groups.length > 0 && !(await this.consent.hasAccepted(userId))) {
      throw new ForbiddenException(
        'Aceite o termo de risco do WhatsApp antes de ler grupos de WhatsApp',
      );
    }
    for (const group of groups) {
      if (!isValidGroupId(group.groupId)) {
        throw new BadRequestException('Identificador de grupo inválido');
      }
      if (destination.groupId !== null && isSameGroup(group.groupId, destination.groupId)) {
        throw new BadRequestException('O grupo de origem não pode ser o grupo de destino');
      }
    }
    return Promise.all(sources.map((source) => this.normalizeSource(source)));
  }

  private async normalizeSource(source: NewMonitorSource): Promise<NewMonitorSource> {
    if (source.kind === 'WHATSAPP_GROUP') {
      return { kind: 'WHATSAPP_GROUP', groupId: source.groupId };
    }
    try {
      const safe = await assertSafeEgressUrl(source.url ?? '');
      return { kind: 'PAGE_SCAN', url: safe.toString() };
    } catch (error) {
      if (error instanceof EgressBlockedError) {
        throw new BadRequestException('Endereço da página não permitido');
      }
      throw error;
    }
  }
}
