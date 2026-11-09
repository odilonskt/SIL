import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { MailService } from '../shared/mail/mail.service';
import { sendMailBestEffort } from '../shared/mail/safe-send';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CreateSupportTicketDto } from './dto/create-support-ticket.dto';
import { RespondTicketDto } from './dto/respond-ticket.dto';
import { MAX_LIST_ITEMS } from '../shared/pagination/max-list-items';

const TICKET_SELECT = {
  id: true,
  subject: true,
  message: true,
  status: true,
  adminReply: true,
  respondedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

const ADMIN_TICKET_SELECT = {
  ...TICKET_SELECT,
  user: { select: { id: true, name: true, email: true } },
} as const;

@Injectable()
export class SupportService {
  private readonly logger = new Logger(SupportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
    private readonly mailService: MailService,
  ) {}

  async create(userId: string, dto: CreateSupportTicketDto) {
    const ticket = await this.prisma.supportTicket.create({
      data: {
        userId,
        subject: dto.subject,
        message: dto.message,
      },
      select: { ...TICKET_SELECT, user: { select: { email: true } } },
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

    // O chamado já foi gravado: falha no aviso por e-mail não pode virar 500 (o cliente repetiria e duplicaria).
    await sendMailBestEffort(this.logger, 'support.ticket-created', () =>
      this.mailService.sendSupportTicketCreatedEmail(ticket.user.email, ticket.subject),
    );

    const { user: _user, ...rest } = ticket;
    return rest;
  }

  findAll(userId: string) {
    return this.prisma.supportTicket.findMany({
      where: { userId },
      select: TICKET_SELECT,
      orderBy: { createdAt: 'desc' },
      take: MAX_LIST_ITEMS,
    });
  }

  findAllForAdmin(status?: 'OPEN' | 'IN_PROGRESS' | 'CLOSED') {
    return this.prisma.supportTicket.findMany({
      where: status ? { status } : {},
      select: ADMIN_TICKET_SELECT,
      orderBy: { createdAt: 'desc' },
    });
  }

  async respond(adminUserId: string, ticketId: string, dto: RespondTicketDto) {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
      select: { id: true, subject: true, user: { select: { email: true } } },
    });
    if (!ticket) {
      throw new NotFoundException('Chamado não encontrado');
    }

    const updated = await this.prisma.supportTicket.update({
      where: { id: ticketId },
      data: {
        status: dto.status,
        ...(dto.reply ? { adminReply: dto.reply, respondedAt: new Date() } : {}),
      },
      select: ADMIN_TICKET_SELECT,
    });

    await this.prisma.auditLog.create({
      data: {
        action: 'SUPPORT_TICKET_UPDATED',
        entity: 'SupportTicket',
        entityId: ticketId,
        userId: adminUserId,
      },
    });

    await this.notificationsService.create(updated.user.id, {
      type: 'SUPPORT_TICKET_UPDATED',
      title: 'Chamado atualizado',
      message: dto.reply
        ? `Seu chamado "${ticket.subject}" recebeu uma resposta.`
        : `Seu chamado "${ticket.subject}" mudou de status.`,
    });

    // A resposta já foi gravada: o aviso por e-mail é best effort, como na criação.
    await sendMailBestEffort(this.logger, 'support.ticket-updated', () =>
      this.mailService.sendSupportTicketUpdatedEmail(
        ticket.user.email,
        ticket.subject,
        dto.status,
        dto.reply,
      ),
    );

    return updated;
  }
}
