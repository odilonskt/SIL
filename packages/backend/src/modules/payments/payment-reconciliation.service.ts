import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationsService } from '../notifications/notifications.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { MercadoPagoPayment, MercadoPagoProvider } from './providers/mercadopago.provider';

export type ReconciliationKind = 'MISSING_LOCAL' | 'STATUS_MISMATCH' | 'AMOUNT_MISMATCH';

export interface ReconciliationFinding {
  kind: ReconciliationKind;
  providerPaymentId: string;
}

export interface ReconciliationSummary {
  checked: number;
  findings: number;
  newFindings: number;
  notifiedAdmins: number;
  /** Teto de páginas atingido: os pagamentos mais antigos da janela NÃO foram verificados. */
  truncated: boolean;
}

const DEFAULT_RECONCILE_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
// O Mercado Pago reentrega notificações a cada 15 min: uma divergência de menos
// de 30 min pode ser só um webhook ainda em trânsito, não um pagamento perdido.
const GRACE_MS = 30 * 60 * 1000;
const AMOUNT_TOLERANCE = 0.005;
const MAX_IDS_IN_NOTIFICATION = 10;

/**
 * Reconciliação diária (#105): compara o que o Mercado Pago diz (API oficial,
 * `GET /v1/payments/search`) com `Payment` local e REGISTRA divergências para
 * revisão humana (AuditLog + notificação aos ADMIN). Nunca corrige valores nem
 * ativa/revoga plano sozinha: pagamento "perdido" vira um alerta, não um efeito.
 */
@Injectable()
export class PaymentReconciliationService {
  private readonly logger = new Logger(PaymentReconciliationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly mercadoPagoProvider: MercadoPagoProvider,
    private readonly notifications: NotificationsService,
    private readonly planAccess: PlanAccessService,
  ) {}

  /**
   * Checkout Stripe abandonado: `PENDING` com `expiresAt` no passado vira `EXPIRED`. Idempotente (BullMQ
   * retenta) e restrito ao necessário: Mercado Pago (`expiresAt` nulo), pagamentos confirmados e os ainda no
   * prazo não são tocados. Pagamento confirmado depois ainda vira CONFIRMED (a confirmação vence a expiração).
   */
  async expirePending(
    now: Date = new Date(),
  ): Promise<{ expired: number; expiredSubscriptions: number }> {
    const result = await this.prisma.payment.updateMany({
      where: { status: 'PENDING', expiresAt: { lt: now } },
      data: { status: 'EXPIRED' },
    });
    // Mesmo job diário: assinatura paga vencida volta ao plano FREE (#93).
    const subs = await this.planAccess.expireOverdueSubscriptions(now);
    return { expired: result.count, expiredSubscriptions: subs.expired };
  }

  async reconcile(now: Date = new Date()): Promise<ReconciliationSummary> {
    const days = this.config.get<number>('RECONCILE_DAYS') ?? DEFAULT_RECONCILE_DAYS;
    const beginDate = new Date(now.getTime() - days * DAY_MS);
    const { payments: remotePayments, truncated } = await this.mercadoPagoProvider.searchPayments({
      beginDate,
      endDate: now,
    });
    if (truncated) {
      // A busca é em ordem decrescente: o que ficou de fora é o mais antigo da janela, e
      // divergências ali não seriam vistas. Nunca silencioso: log + AuditLog + resumo.
      this.logger.warn(
        `Reconciliação de pagamentos truncada pelo teto de páginas (${remotePayments.length} verificáveis desde ${beginDate.toISOString()}): pagamentos mais antigos da janela não foram conferidos`,
      );
      await this.prisma.auditLog.create({
        data: {
          action: 'PAYMENT_RECONCILIATION_TRUNCATED',
          entity: 'Payment',
          entityId: `${beginDate.toISOString()}..${now.toISOString()}`,
        },
      });
    }

    const findings: ReconciliationFinding[] = [];
    let checked = 0;
    for (const remote of remotePayments) {
      if (!this.isOurs(remote) || this.isInGracePeriod(remote, now)) {
        continue;
      }
      checked += 1;
      const kind = await this.classify(remote);
      if (kind) {
        findings.push({ kind, providerPaymentId: String(remote.id) });
      }
    }

    // Já reportada em execução anterior: não duplica o registro nem notifica de novo.
    const fresh: ReconciliationFinding[] = [];
    const seen = new Set<string>();
    for (const finding of findings) {
      // Mesmo pagamento repetido na busca (páginas sobrepostas): o findFirst ainda não vê o AuditLog, pois
      // ele só é gravado depois do laço, então sem isto sairia aviso e registro em dobro.
      const key = `${this.actionOf(finding)}:${finding.providerPaymentId}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      const already = await this.prisma.auditLog.findFirst({
        where: { action: this.actionOf(finding), entityId: finding.providerPaymentId },
        select: { id: true },
      });
      if (!already) {
        fresh.push(finding);
      }
    }

    // Notifica ANTES de gravar o AuditLog, que é o dedupe: se a notificação falhar, o retry do job ainda vê as
    // divergências como novas. Gravando antes, o retry as achava já registradas e os ADMIN nunca eram avisados.
    // O custo é no máximo um aviso repetido (se o AuditLog falhar depois, ou se só parte dos ADMIN foi avisada).
    const notifiedAdmins = fresh.length > 0 ? await this.notifyAdmins(fresh) : 0;
    for (const finding of fresh) {
      await this.prisma.auditLog.create({
        data: {
          action: this.actionOf(finding),
          entity: 'Payment',
          entityId: finding.providerPaymentId,
        },
      });
    }
    if (fresh.length > 0) {
      this.logger.warn(`Reconciliação de pagamentos: ${fresh.length} divergência(s) nova(s)`);
    }

    return {
      checked,
      findings: findings.length,
      newFindings: fresh.length,
      notifiedAdmins,
      truncated,
    };
  }

  private actionOf(finding: ReconciliationFinding): string {
    return `PAYMENT_RECONCILIATION_${finding.kind}`;
  }

  // Só pagamentos criados por este sistema (external_reference "<userId>:<planId>[:<id>]");
  // outras cobranças da mesma conta do provedor não são da conta deste SaaS.
  private isOurs(remote: MercadoPagoPayment): boolean {
    const [userId, planId] = (remote.external_reference ?? '').split(':');
    return Boolean(userId && planId);
  }

  private isInGracePeriod(remote: MercadoPagoPayment, now: Date): boolean {
    const stamp = remote.date_last_updated ?? remote.date_created;
    if (!stamp) {
      return false;
    }
    const time = Date.parse(stamp);
    return Number.isFinite(time) && now.getTime() - time < GRACE_MS;
  }

  private async classify(remote: MercadoPagoPayment): Promise<ReconciliationKind | null> {
    const externalReference = String(remote.id);
    const local = await this.prisma.payment.findUnique({
      where: { externalReference },
      select: { status: true, amount: true },
    });

    if (remote.status === 'approved') {
      if (!local) {
        // Webhook perdido com o Payment ainda PENDING do checkout (3º segmento)?
        const pending = await this.findCheckoutPayment(remote);
        return pending ? 'STATUS_MISMATCH' : 'MISSING_LOCAL';
      }
      if (local.status !== 'CONFIRMED') {
        return 'STATUS_MISMATCH';
      }
      return Math.abs(local.amount - remote.transaction_amount) > AMOUNT_TOLERANCE
        ? 'AMOUNT_MISMATCH'
        : null;
    }

    if (remote.status === 'refunded' || remote.status === 'charged_back') {
      // Reembolsado no provedor e ainda CONFIRMED aqui: o plano pode seguir ativo.
      return local?.status === 'CONFIRMED' ? 'STATUS_MISMATCH' : null;
    }

    return null;
  }

  private async findCheckoutPayment(remote: MercadoPagoPayment) {
    const [userId, , checkoutPaymentId] = (remote.external_reference ?? '').split(':');
    if (!checkoutPaymentId) {
      return null;
    }
    return this.prisma.payment.findFirst({
      where: { id: checkoutPaymentId, userId },
      select: { id: true },
    });
  }

  private async notifyAdmins(fresh: ReconciliationFinding[]): Promise<number> {
    const admins = await this.prisma.user.findMany({
      where: { role: 'ADMIN', isActive: true },
      select: { id: true },
    });
    // Só ids do provedor e o tipo da divergência: nada de dado pessoal na mensagem.
    const ids = fresh
      .slice(0, MAX_IDS_IN_NOTIFICATION)
      .map((f) => `${f.providerPaymentId} (${f.kind})`)
      .join(', ');
    const extra =
      fresh.length > MAX_IDS_IN_NOTIFICATION
        ? ` e mais ${fresh.length - MAX_IDS_IN_NOTIFICATION}`
        : '';

    for (const admin of admins) {
      await this.notifications.create(admin.id, {
        type: 'PAYMENT_RECONCILIATION',
        title: 'Divergência na reconciliação de pagamentos',
        message: `${fresh.length} pagamento(s) divergente(s) entre o Mercado Pago e o sistema: ${ids}${extra}. Revise no log de auditoria (PAYMENT_RECONCILIATION_*).`,
      });
    }
    return admins.length;
  }
}
