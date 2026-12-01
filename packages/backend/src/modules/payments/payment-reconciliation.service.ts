import { Injectable } from '@nestjs/common';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';

/**
 * Varredura periódica de pagamentos (o job `expire-pending`). A reconciliação diária com a API do Mercado Pago
 * (#105) saiu junto com o provedor.
 */
@Injectable()
export class PaymentReconciliationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly planAccess: PlanAccessService,
  ) {}

  /**
   * Checkout abandonado: `PENDING` com `expiresAt` no passado vira `EXPIRED`. Idempotente (BullMQ retenta) e
   * restrito ao necessário: pagamentos confirmados e os ainda no prazo não são tocados. Pagamento confirmado
   * depois ainda vira CONFIRMED (a confirmação vence a expiração).
   */
  async expirePending(
    now: Date = new Date(),
  ): Promise<{ expired: number; expiredSubscriptions: number }> {
    const result = await this.prisma.payment.updateMany({
      where: { status: 'PENDING', expiresAt: { lt: now } },
      data: { status: 'EXPIRED' },
    });
    // Mesmo job: assinatura paga vencida volta ao plano FREE (#93).
    const subs = await this.planAccess.expireOverdueSubscriptions(now);
    return { expired: result.count, expiredSubscriptions: subs.expired };
  }
}
