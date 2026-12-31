import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { PaymentReconciliationService } from '../application/payment-reconciliation.service';

export const PAYMENT_RECONCILIATION_QUEUE = 'payment-reconciliation';
export const EXPIRE_PENDING_JOB = 'expire-pending';
export const EXPIRE_SUBSCRIPTIONS_JOB = 'expire-subscriptions';

@Processor(PAYMENT_RECONCILIATION_QUEUE)
export class PaymentReconciliationProcessor extends WorkerHost {
  private readonly logger = new Logger(PaymentReconciliationProcessor.name);

  constructor(private readonly service: PaymentReconciliationService) {
    super();
  }

  // Idempotente (BullMQ retenta): divergência já registrada não é duplicada nem renotificada.
  async process(job: Job) {
    if (job.name === EXPIRE_PENDING_JOB) {
      const result = await this.service.expirePending();
      if (result.expired > 0) {
        this.logger.log(`Checkouts vencidos: ${result.expired} pagamento(s) PENDING -> EXPIRED`);
      }
      if (result.expiredSubscriptions > 0) {
        this.logger.log(
          `Assinaturas vencidas: ${result.expiredSubscriptions} voltaram ao plano FREE`,
        );
      }
      return result;
    }
    if (job.name === EXPIRE_SUBSCRIPTIONS_JOB) {
      const result = await this.service.expireSubscriptions();
      if (result.expired > 0) {
        this.logger.log(`Assinaturas vencidas: ${result.expired} voltaram ao plano FREE`);
      }
      return result;
    }
    // Job desconhecido (ex.: o agendador `reconcile` do Mercado Pago, removido no boot): nada a fazer.
    this.logger.warn(`Job de pagamentos ignorado: ${job.name}`);
    return { ignored: true };
  }
}
