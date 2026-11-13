import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { PaymentReconciliationService } from './payment-reconciliation.service';

export const PAYMENT_RECONCILIATION_QUEUE = 'payment-reconciliation';

@Processor(PAYMENT_RECONCILIATION_QUEUE)
export class PaymentReconciliationProcessor extends WorkerHost {
  private readonly logger = new Logger(PaymentReconciliationProcessor.name);

  constructor(private readonly service: PaymentReconciliationService) {
    super();
  }

  // Idempotente (BullMQ retenta): divergência já registrada não é duplicada nem renotificada.
  async process() {
    const summary = await this.service.reconcile();
    this.logger.log(
      `Reconciliação: ${summary.checked} verificados, ${summary.newFindings} divergência(s) nova(s)${summary.truncated ? ' (TRUNCADA pelo teto de páginas)' : ''}`,
    );
    return summary;
  }
}
