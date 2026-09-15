import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import { MailService } from '../shared/mail/mail.service';
import { PrismaService } from '../shared/prisma/prisma.service';

const SUBSCRIBER_BATCH_SIZE = 200;

@Injectable()
export class StatusSubscriptionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
    private readonly configService: ConfigService,
  ) {}

  async subscribe(email: string) {
    const subscriber = await this.prisma.statusSubscriber.upsert({
      where: { email },
      update: {},
      create: { email, unsubscribeToken: randomBytes(24).toString('hex') },
      select: { unsubscribeToken: true },
    });

    await this.mailService.sendStatusSubscriptionConfirmedEmail(
      email,
      this.unsubscribeUrl(subscriber.unsubscribeToken),
    );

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

  private unsubscribeUrl(token: string): string {
    const apiBaseUrl =
      this.configService.get<string>('API_BASE_URL') || 'http://localhost:3001';
    return `${apiBaseUrl}/api/v1/status/unsubscribe?token=${token}`;
  }
}
