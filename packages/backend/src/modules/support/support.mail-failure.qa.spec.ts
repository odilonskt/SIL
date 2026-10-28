import { Test } from '@nestjs/testing';
import { NotificationsService } from '../notifications/notifications.service';
import { MailService } from '../shared/mail/mail.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { SupportService } from './support.service';

// DEFEITO CONHECIDO (issue [qa] mail: falha de SMTP). Ao corrigir, troque `it.failing` por `it`.
describe('SupportService.create com SMTP fora (QA)', () => {
  it.failing('nao devolve 500 depois de gravar o chamado quando o e-mail falha', async () => {
    const prisma = {
      supportTicket: {
        create: jest.fn().mockResolvedValue({ id: 't1', subject: 's', user: { email: 'a@b.c' } }),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    const mod = await Test.createTestingModule({
      providers: [
        SupportService,
        { provide: PrismaService, useValue: prisma },
        { provide: NotificationsService, useValue: { create: jest.fn().mockResolvedValue({}) } },
        {
          provide: MailService,
          useValue: {
            sendSupportTicketCreatedEmail: jest.fn().mockRejectedValue(new Error('SMTP down')),
          },
        },
      ],
    }).compile();

    const created = mod.get(SupportService).create('u1', {
      subject: 's',
      message: 'mensagem longa ok',
    });
    await expect(created).resolves.toBeDefined();
    expect(prisma.supportTicket.create).toHaveBeenCalledTimes(1);
  });
});
