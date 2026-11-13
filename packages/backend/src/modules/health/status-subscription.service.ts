import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'crypto';
import { MailService } from '../shared/mail/mail.service';
import { MailBatchResult, maskEmails, runMailBatch } from '../shared/mail/safe-send';
import { PrismaService } from '../shared/prisma/prisma.service';

const SUBSCRIBER_BATCH_SIZE = 200;
const CONFIRMATION_TTL_MS = 48 * 3600_000;
const CONFIRMATION_RESEND_WINDOW_MS = 3600_000;

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

/** Resultado do aviso aos inscritos confirmados. */
export interface StatusNotificationSummary {
  /** Inscritos cujo e-mail entrou na fila (o envio em si é assíncrono, com retentativas). */
  notified: number;
  /** Inscritos cujo e-mail não entrou na fila (ex.: Redis fora do ar). */
  failed: number;
  /** Só em `createIncident`: o aviso parou por erro (ex.: banco) antes de terminar; use `POST /status/notify`. */
  aborted?: boolean;
}

@Injectable()
export class StatusSubscriptionService {
  private readonly logger = new Logger(StatusSubscriptionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
    private readonly configService: ConfigService,
  ) {}

  async subscribe(rawEmail: string) {
    const email = rawEmail.trim().toLowerCase();
    // Mesma resposta para endereço novo, pendente ou confirmado (sem enumeração).
    const response = {
      message: 'Se o endereço for válido, enviamos um link de confirmação por e-mail',
    };

    const token = randomBytes(24).toString('hex');
    const now = new Date();
    const pending = {
      confirmTokenHash: sha256(token),
      confirmExpiresAt: new Date(now.getTime() + CONFIRMATION_TTL_MS),
      confirmationSentAt: now,
    };

    // Reserva atômica do envio: só quem vence o updateMany condicional (pendente fora da janela
    // de 1 h) ou o create (endereço novo, e-mail único -> P2002 para o perdedor) envia o e-mail.
    const { count } = await this.prisma.statusSubscriber.updateMany({
      where: {
        email,
        confirmedAt: null,
        OR: [
          { confirmationSentAt: null },
          { confirmationSentAt: { lt: new Date(now.getTime() - CONFIRMATION_RESEND_WINDOW_MS) } },
        ],
      },
      data: pending,
    });
    if (count === 0) {
      try {
        await this.prisma.statusSubscriber.create({
          data: { email, unsubscribeToken: randomBytes(24).toString('hex'), ...pending },
        });
      } catch (error) {
        // Já existe (confirmado, dentro da janela ou corrida perdida): não envia.
        if ((error as { code?: string }).code === 'P2002') return response;
        throw error;
      }
    }

    // Sem await: o tempo de resposta não pode depender do SMTP (revelaria o estado do endereço),
    // e uma falha de SMTP também não muda a resposta.
    void this.mailService
      .sendStatusSubscriptionConfirmationEmail(
        email,
        `${this.frontendUrl()}/status/confirm?token=${token}`,
      )
      .catch((error: Error) =>
        this.logger.error(`Falha ao enviar confirmação de status: ${error.message}`),
      );

    return response;
  }

  async confirm(token: string) {
    const invalid = () => new BadRequestException('Link de confirmação inválido ou expirado');
    if (!token) throw invalid();
    // Busca pelo hash (único) em uma só operação atômica: não há comparação de segredo em memória.
    const now = new Date();
    const { count } = await this.prisma.statusSubscriber.updateMany({
      where: { confirmTokenHash: sha256(token), confirmedAt: null, confirmExpiresAt: { gt: now } },
      data: { confirmedAt: now, confirmTokenHash: null, confirmExpiresAt: null },
    });
    if (count === 0) throw invalid();
    return { message: 'Inscrição confirmada' };
  }

  async unsubscribe(token: string) {
    // Um `token` undefined viraria um where{} sem filtro no Prisma, o que
    // apagaria TODOS os inscritos — nunca confiar em query param sem validar.
    if (!token) {
      throw new BadRequestException('Token de cancelamento inválido');
    }
    await this.prisma.statusSubscriber.deleteMany({
      where: { unsubscribeToken: token },
    });
    return { message: 'Inscrição cancelada' };
  }

  listIncidents() {
    return this.prisma.statusIncident.findMany({
      select: {
        id: true,
        title: true,
        message: true,
        severity: true,
        resolvedAt: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
  }

  async createIncident(
    adminUserId: string,
    title: string,
    message: string,
    severity?: 'INFO' | 'MINOR' | 'MAJOR',
  ) {
    const incident = await this.prisma.statusIncident.create({
      data: { title, message, severity },
    });

    // O incidente já está publicado. Falha ao avisar os inscritos não pode virar 500: o administrador
    // repetiria o POST e criaria um segundo incidente. Fica no log e em `notification.aborted`.
    let notification: StatusNotificationSummary;
    try {
      notification = await this.notifySubscribers(adminUserId, `${title}: ${message}`, incident.id);
    } catch (error) {
      this.logger.error(
        `Falha ao avisar os inscritos do incidente ${incident.id}: ${maskEmails(
          error instanceof Error ? error.message : String(error),
        )}`,
      );
      notification = { notified: 0, failed: 0, aborted: true };
    }

    return { ...incident, notification };
  }

  async resolveIncident(adminUserId: string, id: string) {
    const incident = await this.prisma.statusIncident.update({
      where: { id },
      data: { resolvedAt: new Date() },
    });

    await this.prisma.auditLog.create({
      data: {
        action: 'STATUS_INCIDENT_RESOLVED',
        entity: 'StatusIncident',
        entityId: id,
        userId: adminUserId,
      },
    });

    return incident;
  }

  async notifySubscribers(
    adminUserId: string,
    message: string,
    incidentId?: string,
  ): Promise<StatusNotificationSummary> {
    await this.prisma.auditLog.create({
      data: {
        action: 'STATUS_UPDATE_NOTIFIED',
        entity: 'StatusSubscriber',
        entityId: incidentId ?? 'broadcast',
        userId: adminUserId,
      },
    });

    // Um envio que falha não interrompe os demais; o resumo diz quantos entraram na fila e quantos não.
    const totals: MailBatchResult = { total: 0, enqueued: 0, failed: 0 };
    let cursor: string | undefined;
    for (;;) {
      const subscribers = await this.prisma.statusSubscriber.findMany({
        where: { confirmedAt: { not: null } },
        take: SUBSCRIBER_BATCH_SIZE,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
        orderBy: { id: 'asc' },
        select: { id: true, email: true, unsubscribeToken: true },
      });
      if (subscribers.length === 0) break;

      const batch = await runMailBatch(subscribers, (subscriber) =>
        this.mailService.sendStatusUpdateEmail(
          subscriber.email,
          message,
          this.unsubscribeUrl(subscriber.unsubscribeToken),
        ),
      );
      totals.total += batch.total;
      totals.enqueued += batch.enqueued;
      totals.failed += batch.failed;

      cursor = subscribers[subscribers.length - 1].id;
      if (subscribers.length < SUBSCRIBER_BATCH_SIZE) break;
    }

    if (totals.failed > 0) {
      this.logger.warn(
        `Aviso de status: ${totals.failed} de ${totals.total} e-mails não entraram na fila`,
      );
    }

    return { notified: totals.enqueued, failed: totals.failed };
  }

  /** Página do frontend (GET não age; o clique faz o POST). */
  unsubscribeUrl(token: string): string {
    return `${this.frontendUrl()}/status/unsubscribe?token=${encodeURIComponent(token)}`;
  }

  private frontendUrl(): string {
    return (this.configService.get<string>('FRONTEND_URL') || 'http://localhost:3000').replace(
      /\/+$/,
      '',
    );
  }
}
