import { Injectable, Logger } from '@nestjs/common';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { PaymentsService } from './payments.service';

const PENDING_PLACEHOLDER = 'pending:';
const RECONCILE_BATCH = 100;

/**
 * Varredura periódica de pagamentos (o job `expire-pending`). A reconciliação diária com a API do Mercado Pago
 * (#105) saiu junto com o provedor.
 */
@Injectable()
export class PaymentReconciliationService {
  private readonly logger = new Logger(PaymentReconciliationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly planAccess: PlanAccessService,
    private readonly payments: PaymentsService,
  ) {}

  /**
   * Checkout abandonado: `PENDING` com `expiresAt` no passado vira `EXPIRED`. Idempotente (BullMQ retenta) e
   * restrito ao necessário: pagamentos confirmados e os ainda no prazo não são tocados. Pagamento confirmado
   * depois ainda vira CONFIRMED (a confirmação vence a expiração).
   */
  async expirePending(
    now: Date = new Date(),
  ): Promise<{ expired: number; expiredSubscriptions: number }> {
    // Antes de expirar, pergunta à Stripe: se todas as reentregas do webhook se perderam, o pagamento pago é
    // confirmado aqui (mesmo caminho do webhook). Erro do provedor deixa o Payment PENDING para a próxima rodada.
    const keepPending = await this.recoverPaidSessions(now);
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
   * `expire-subscriptions`, agendado com ou sem Stripe; o `expire-pending` também chama, e as duas são idempotentes.
   */
  async expireSubscriptions(now: Date = new Date()): Promise<{ expired: number }> {
    return this.planAccess.expireOverdueSubscriptions(now);
  }

  /** Devolve os ids que NÃO devem expirar agora (consulta à Stripe falhou). */
  private async recoverPaidSessions(now: Date): Promise<string[]> {
    const keepPending: string[] = [];
    const seen: string[] = [];
    // Em lotes: nada vencido é expirado sem antes ter sido consultado.
    for (;;) {
      const candidates = await this.prisma.payment.findMany({
        where: {
          status: 'PENDING',
          provider: 'stripe',
          expiresAt: { lt: now },
          NOT: { externalReference: { startsWith: PENDING_PLACEHOLDER } },
          ...(seen.length > 0 && { id: { notIn: seen } }),
        },
        select: { id: true, externalReference: true },
        take: RECONCILE_BATCH,
      });
      if (candidates.length === 0) break;
      for (const payment of candidates) {
        seen.push(payment.id);
        try {
          await this.payments.reconcileStripePayment(payment);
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
}
