import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailService } from '../shared/mail/mail.service';
import { MailBatchResult, runMailBatch } from '../shared/mail/safe-send';
import { PrismaService } from '../shared/prisma/prisma.service';

const USER_EMAIL_BATCH_SIZE = 200;

/** O que o administrador recebe ao avisar a mudança dos termos. */
export interface TermsNotificationSummary {
  /** Versão dos termos que acabou de ser publicada. */
  version: number;
  /** Contas ativas que deviam receber o aviso. */
  recipients: number;
  /** E-mails que entraram na fila (o envio em si é assíncrono, com retentativas). */
  enqueued: number;
  /** E-mails que não entraram na fila (ex.: Redis fora do ar). */
  failed: number;
}

@Injectable()
export class LegalService {
  private readonly logger = new Logger(LegalService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
    private readonly configService: ConfigService,
  ) {}

  async getTermsVersion() {
    const doc = await this.prisma.legalDocument.upsert({
      where: { type: 'TERMS' },
      update: {},
      create: { type: 'TERMS' },
      select: { version: true, updatedAt: true },
    });
    return doc;
  }

  async notifyTermsUpdated(adminUserId: string): Promise<TermsNotificationSummary> {
    const doc = await this.prisma.legalDocument.upsert({
      where: { type: 'TERMS' },
      update: { version: { increment: 1 } },
      create: { type: 'TERMS' },
      select: { version: true },
    });

    await this.prisma.auditLog.create({
      data: {
        action: 'TERMS_UPDATED_NOTIFIED',
        entity: 'LegalDocument',
        entityId: 'TERMS',
        userId: adminUserId,
      },
    });

    const frontendUrl = this.configService.get<string>('FRONTEND_URL') || 'http://localhost:3000';
    const termsUrl = `${frontendUrl}/terms`;

    // Cada e-mail é um job da fila (a requisição só enfileira) e a chave do job leva a versão: um
    // novo aviso da MESMA versão não duplica, e uma versão nova nunca é descartada pela anterior.
    // Um envio que falha não interrompe os demais; o resumo diz quantos entraram e quantos não.
    const totals: MailBatchResult = { total: 0, enqueued: 0, failed: 0 };
    let cursor: string | undefined;
    for (;;) {
      const users = await this.prisma.user.findMany({
        // Conta desativada não recebe o aviso.
        where: { isActive: true },
        take: USER_EMAIL_BATCH_SIZE,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
        orderBy: { id: 'asc' },
        select: { id: true, email: true },
      });
      if (users.length === 0) break;

      const batch = await runMailBatch(users, (user) =>
        this.mailService.sendTermsUpdatedEmail(user.email, termsUrl, doc.version),
      );
      totals.total += batch.total;
      totals.enqueued += batch.enqueued;
      totals.failed += batch.failed;

      cursor = users[users.length - 1].id;
      if (users.length < USER_EMAIL_BATCH_SIZE) break;
    }

    if (totals.failed > 0) {
      this.logger.warn(
        `Aviso dos termos v${doc.version}: ${totals.failed} de ${totals.total} e-mails não entraram na fila`,
      );
    }

    return {
      version: doc.version,
      recipients: totals.total,
      enqueued: totals.enqueued,
      failed: totals.failed,
    };
  }
}
