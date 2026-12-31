import { Injectable, Logger } from '@nestjs/common';
import { PlanAccessService } from '../../shared/plan-access/plan-access.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { RedisService } from '../../shared/redis/redis.service';
import { PaymentsService } from './payments.service';

const RECONCILE_BATCH = 100;
// Pix/boleto pago depois de o checkout sair de PENDING: se o webhook se perdeu, só esta releitura o recupera. O
// vencimento do boleto/Pix é de 3 dias (preferência), então 7 dias cobrem com folga a compensação.
const RECHECK_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
// Para não martelar a API: cada Payment é reconsultado no máximo a cada 6 h, e há um teto por rodada.
const RECHECK_INTERVAL_SECONDS = 6 * 60 * 60;
const RECHECK_MAX_PER_RUN = 100;

/** Varredura periódica de pagamentos (o job `expire-pending`): recupera webhook perdido antes de expirar. */
@Injectable()
export class PaymentReconciliationService {
  private readonly logger = new Logger(PaymentReconciliationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly planAccess: PlanAccessService,
    private readonly payments: PaymentsService,
    private readonly redis: RedisService,
  ) {}

  /**
   * Checkout abandonado: `PENDING` com `expiresAt` no passado vira `EXPIRED`. Idempotente (BullMQ retenta) e
   * restrito ao necessário: pagamentos confirmados e os ainda no prazo não são tocados. Pagamento confirmado
   * depois ainda vira CONFIRMED (a confirmação vence a expiração).
   */
  async expirePending(
    now: Date = new Date(),
  ): Promise<{ expired: number; expiredSubscriptions: number }> {
    // Antes de expirar, pergunta ao Mercado Pago: se todas as reentregas do webhook se perderam, o pagamento pago é
    // confirmado aqui (mesmo caminho do webhook). Erro do provedor deixa o Payment PENDING para a próxima rodada.
    const keepPending = await this.recoverPaidSessions(now);
    await this.recheckClosed(now);
    const result = await this.prisma.payment.updateMany({
      where: {
        status: 'PENDING',
        expiresAt: { lt: now },
        ...(keepPending.length > 0 && { id: { notIn: keepPending } }),
      },
      data: { status: 'EXPIRED' },
    });
    // Mesmo job: assinatura paga vencida volta ao plano FREE (#93).
    const subs = await this.planAccess.expireOverdueSubscriptions(now);
    return { expired: result.count, expiredSubscriptions: subs.expired };
  }

  /**
   * Assinatura paga ou do teste grátis do cadastro vencida volta ao FREE (BR-PAY-011, BR-PAY-022). Roda no job
   * `expire-subscriptions`, agendado com ou sem Mercado Pago; o `expire-pending` também chama, e as duas são idempotentes.
   */
  async expireSubscriptions(now: Date = new Date()): Promise<{ expired: number }> {
    return this.planAccess.expireOverdueSubscriptions(now);
  }

  /** Devolve os ids que NÃO devem expirar agora (consulta ao provedor falhou). */
  private async recoverPaidSessions(now: Date): Promise<string[]> {
    const keepPending: string[] = [];
    const seen: string[] = [];
    // Em lotes: nada vencido é expirado sem antes ter sido consultado.
    for (;;) {
      const candidates = await this.prisma.payment.findMany({
        where: {
          status: 'PENDING',
          provider: 'mercadopago',
          expiresAt: { lt: now },
          ...(seen.length > 0 && { id: { notIn: seen } }),
        },
        select: { id: true },
        take: RECONCILE_BATCH,
      });
      if (candidates.length === 0) break;
      for (const payment of candidates) {
        seen.push(payment.id);
        try {
          await this.payments.reconcilePayment(payment.id);
        } catch (error) {
          keepPending.push(payment.id);
          // Só o id do Payment local: nunca a mensagem do provedor.
          this.logger.warn(
            `Reconciliação do pagamento ${payment.id} falhou; segue PENDING até a próxima rodada (${error instanceof Error ? error.name : 'erro'})`,
          );
        }
      }
    }
    return keepPending;
  }

  /** `EXPIRED` e `FAILED` recentes: pagamento aprovado depois ainda confirma (pelo mesmo caminho do webhook). */
  private async recheckClosed(now: Date): Promise<void> {
    let lastId = '';
    let queried = 0;
    while (queried < RECHECK_MAX_PER_RUN) {
      const candidates = await this.prisma.payment.findMany({
        where: {
          status: { in: ['EXPIRED', 'FAILED'] },
          provider: 'mercadopago',
          createdAt: { gte: new Date(now.getTime() - RECHECK_WINDOW_MS) },
          id: { gt: lastId },
        },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: RECONCILE_BATCH,
      });
      if (candidates.length === 0) break;
      for (const { id } of candidates) {
        lastId = id;
        if (queried >= RECHECK_MAX_PER_RUN) break;
        if (!(await this.redis.claimOnce(`payments:recheck:${id}`, RECHECK_INTERVAL_SECONDS))) {
          continue;
        }
        queried += 1;
        try {
          await this.payments.reconcilePayment(id);
        } catch (error) {
          this.logger.warn(
            `Releitura do pagamento ${id} falhou; volta no próximo intervalo (${error instanceof Error ? error.name : 'erro'})`,
          );
        }
      }
    }
  }
}
