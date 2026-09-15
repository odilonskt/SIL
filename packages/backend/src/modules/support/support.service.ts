import { Injectable } from '@nestjs/common';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CreateSupportTicketDto } from './dto/create-support-ticket.dto';

const TICKET_SELECT = {
  id: true,
  subject: true,
  message: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class SupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async create(userId: string, dto: CreateSupportTicketDto) {
    const ticket = await this.prisma.supportTicket.create({
      data: {
        userId,
        subject: dto.subject,
        message: dto.message,
      },
      select: TICKET_SELECT,
    });

    await this.prisma.auditLog.create({
      data: {
        action: 'SUPPORT_TICKET_CREATED',
        entity: 'SupportTicket',
        entityId: ticket.id,
        userId,
      },
    });

    await this.notificationsService.create(userId, {
      type: 'SUPPORT_TICKET_CREATED',
      title: 'Chamado aberto',
      message: `Recebemos seu chamado "${ticket.subject}". Nossa equipe vai analisar em breve.`,
    });

    return ticket;
  }

  findAll(userId: string) {
    return this.prisma.supportTicket.findMany({
      where: { userId },
      select: TICKET_SELECT,
      orderBy: { createdAt: 'desc' },
    });
  }
}
