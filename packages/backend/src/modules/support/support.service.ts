import { Injectable } from '@nestjs/common';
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
  constructor(private readonly prisma: PrismaService) {}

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
