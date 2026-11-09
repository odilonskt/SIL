import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { NotificationsService } from '../notifications/notifications.service';
import { MailService } from '../shared/mail/mail.service';
import { EmailOutboundQueueService } from '../shared/mail/queue/email-outbound-queue.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { SupportService } from './support.service';

// Defeito corrigido (issue [qa] mail: falha de SMTP). O chamado e a resposta já estão gravados quando o
// e-mail é enviado: uma falha no aviso não pode virar 500, senão o cliente repete e duplica o chamado.
async function build(
  mailService: Pick<MailService, 'sendSupportTicketCreatedEmail' | 'sendSupportTicketUpdatedEmail'>,
) {
  const prisma = {
    supportTicket: {
      create: jest.fn().mockResolvedValue({ id: 't1', subject: 's', user: { email: 'a@b.c' } }),
      findUnique: jest.fn().mockResolvedValue({ id: 't1', subject: 's', user: { email: 'a@b.c' } }),
      update: jest.fn().mockResolvedValue({ id: 't1', status: 'CLOSED', user: { id: 'u1' } }),
    },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
  };
  const mod = await Test.createTestingModule({
    providers: [
      SupportService,
      { provide: PrismaService, useValue: prisma },
      { provide: NotificationsService, useValue: { create: jest.fn().mockResolvedValue({}) } },
      { provide: MailService, useValue: mailService },
    ],
  }).compile();
  return { service: mod.get(SupportService), prisma };
}

describe('SupportService com o e-mail fora do ar (QA)', () => {
  let logSpy: jest.SpyInstance;

  beforeEach(() => {
    logSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });
  afterEach(() => logSpy.mockRestore());

  it('create: não devolve 500 depois de gravar o chamado quando o e-mail falha', async () => {
    const { service, prisma } = await build({
      sendSupportTicketCreatedEmail: jest.fn().mockRejectedValue(new Error('SMTP down')),
      sendSupportTicketUpdatedEmail: jest.fn(),
    });

    const created = service.create('u1', { subject: 's', message: 'mensagem longa ok' });

    await expect(created).resolves.toBeDefined();
    expect(prisma.supportTicket.create).toHaveBeenCalledTimes(1);
  });

  it('create: o erro vai ao log sem o endereço do destinatário', async () => {
    const { service } = await build({
      sendSupportTicketCreatedEmail: jest
        .fn()
        .mockRejectedValue(new Error('550 <a@b.c>: Recipient address rejected')),
      sendSupportTicketUpdatedEmail: jest.fn(),
    });

    await service.create('u1', { subject: 's', message: 'mensagem longa ok' });

    expect(logSpy).toHaveBeenCalledTimes(1);
    expect(String(logSpy.mock.calls[0][0])).not.toContain('a@b.c');
  });

  it('create: com o MailService real e a fila fora do ar (Redis indisponível) o chamado é criado normalmente', async () => {
    // Caminho de produção: o MailService enfileira e, se a fila falha, só loga e devolve false.
    const queue = {
      enqueue: jest.fn().mockRejectedValue(new Error('Redis indisponível')),
    } as unknown as EmailOutboundQueueService;
    const { service, prisma } = await build(new MailService(queue));

    await expect(
      service.create('u1', { subject: 's', message: 'mensagem longa ok' }),
    ).resolves.toBeDefined();
    expect(prisma.supportTicket.create).toHaveBeenCalledTimes(1);
  });

  it('respond: não devolve 500 depois de gravar a resposta quando o e-mail falha', async () => {
    const { service, prisma } = await build({
      sendSupportTicketCreatedEmail: jest.fn(),
      sendSupportTicketUpdatedEmail: jest.fn().mockRejectedValue(new Error('SMTP down')),
    });

    const responded = service.respond('admin', 't1', { status: 'CLOSED', reply: 'resolvido' });

    await expect(responded).resolves.toMatchObject({ id: 't1', status: 'CLOSED' });
    expect(prisma.supportTicket.update).toHaveBeenCalledTimes(1);
  });
});
