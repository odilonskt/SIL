import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'crypto';
import { MailService } from '../shared/mail/mail.service';
import { PrismaService } from '../shared/prisma/prisma.service';

const SUBSCRIBER_BATCH_SIZE = 200;
const CONFIRMATION_TTL_MS = 48 * 3600_000;
const CONFIRMATION_RESEND_WINDOW_MS = 3600_000;

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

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

    await this.notifySubscribers(adminUserId, `${title}: ${message}`, incident.id);

    return incident;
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

  async notifySubscribers(adminUserId: string, message: string, incidentId?: string) {
    await this.prisma.auditLog.create({
      data: {
        action: 'STATUS_UPDATE_NOTIFIED',
        entity: 'StatusSubscriber',
        entityId: incidentId ?? 'broadcast',
        userId: adminUserId,
      },
    });

    let cursor: string | undefined;
    let notified = 0;
    for (;;) {
      const subscribers = await this.prisma.statusSubscriber.findMany({
        where: { confirmedAt: { not: null } },
        take: SUBSCRIBER_BATCH_SIZE,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
        orderBy: { id: 'asc' },
        select: { id: true, email: true, unsubscribeToken: true },
      });
      if (subscribers.length === 0) break;

      await Promise.all(
        subscribers.map((s) =>
          this.mailService.sendStatusUpdateEmail(
            s.email,
            message,
            this.unsubscribeUrl(s.unsubscribeToken),
          ),
        ),
      );

      notified += subscribers.length;
      cursor = subscribers[subscribers.length - 1].id;
      if (subscribers.length < SUBSCRIBER_BATCH_SIZE) break;
    }

    return { notified };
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
