import { Logger } from '@nestjs/common';
import { LegalService } from './legal.service';

type UserRow = { id: string; email: string };

const FRONT = 'https://app.example.com';

const usersFrom = (start: number, count: number): UserRow[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `u${String(start + i).padStart(4, '0')}`,
    email: `user${start + i}@example.com`,
  }));

function build(pages: UserRow[][], version = 3) {
  const prisma = {
    legalDocument: { upsert: jest.fn().mockResolvedValue({ version }) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    user: { findMany: jest.fn().mockResolvedValue([]) },
  };
  for (const page of pages) prisma.user.findMany.mockResolvedValueOnce(page);
  const mail = { sendTermsUpdatedEmail: jest.fn().mockResolvedValue(true) };
  const config = { get: (key: string) => (key === 'FRONTEND_URL' ? FRONT : undefined) };
  const service = new LegalService(prisma as never, mail as never, config as never);
  return { service, prisma, mail };
}

describe('LegalService.notifyTermsUpdated', () => {
  let warn: jest.SpyInstance;

  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });
  afterEach(() => warn.mockRestore());

  it('só avisa contas ativas', async () => {
    const { service, prisma } = build([usersFrom(1, 2)]);

    await service.notifyTermsUpdated('admin');

    expect(prisma.user.findMany.mock.calls[0][0].where).toEqual({ isActive: true });
  });

  it('publica a nova versão, audita a ação e manda a versão e o link dos termos a cada conta', async () => {
    const { service, prisma, mail } = build([usersFrom(1, 2)], 7);

    const summary = await service.notifyTermsUpdated('admin');

    expect(prisma.legalDocument.upsert.mock.calls[0][0].update).toEqual({
      version: { increment: 1 },
    });
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: {
        action: 'TERMS_UPDATED_NOTIFIED',
        entity: 'LegalDocument',
        entityId: 'TERMS',
        userId: 'admin',
      },
    });
    expect(mail.sendTermsUpdatedEmail).toHaveBeenCalledTimes(2);
    expect(mail.sendTermsUpdatedEmail).toHaveBeenCalledWith(
      'user1@example.com',
      `${FRONT}/terms`,
      7,
    );
    expect(mail.sendTermsUpdatedEmail).toHaveBeenCalledWith(
      'user2@example.com',
      `${FRONT}/terms`,
      7,
    );
    expect(summary).toEqual({ version: 7, recipients: 2, enqueued: 2, failed: 0 });
    expect(warn).not.toHaveBeenCalled();
  });

  it('lote com 1 falha entre 3 envia 2 e relata 1; os outros e-mails continuam', async () => {
    const { service, mail } = build([usersFrom(1, 3)]);
    mail.sendTermsUpdatedEmail
      .mockResolvedValueOnce(true)
      .mockRejectedValueOnce(new Error('falhou'))
      .mockResolvedValueOnce(true);

    const summary = await service.notifyTermsUpdated('admin');

    expect(mail.sendTermsUpdatedEmail).toHaveBeenCalledTimes(3);
    expect(summary).toEqual({ version: 3, recipients: 3, enqueued: 2, failed: 1 });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('conta como falha o envio que o MailService informa não ter enfileirado (false)', async () => {
    const { service, mail } = build([usersFrom(1, 2)]);
    mail.sendTermsUpdatedEmail.mockResolvedValueOnce(false).mockResolvedValueOnce(true);

    const summary = await service.notifyTermsUpdated('admin');

    expect(summary).toEqual({ version: 3, recipients: 2, enqueued: 1, failed: 1 });
  });

  it('o aviso do log traz só números, nunca endereço', async () => {
    const { service, mail } = build([usersFrom(1, 2)]);
    mail.sendTermsUpdatedEmail.mockResolvedValue(false);

    await service.notifyTermsUpdated('admin');

    expect(String(warn.mock.calls[0][0])).not.toMatch(/@/);
  });

  it('percorre todas as páginas de 200 contas e soma o resumo', async () => {
    const { service, prisma, mail } = build([usersFrom(1, 200), usersFrom(201, 1)]);

    const summary = await service.notifyTermsUpdated('admin');

    expect(prisma.user.findMany).toHaveBeenCalledTimes(2);
    expect(prisma.user.findMany.mock.calls[1][0]).toMatchObject({
      skip: 1,
      cursor: { id: 'u0200' },
    });
    expect(mail.sendTermsUpdatedEmail).toHaveBeenCalledTimes(201);
    expect(summary).toEqual({ version: 3, recipients: 201, enqueued: 201, failed: 0 });
  });

  it('sem contas ativas devolve o resumo zerado e não envia nada', async () => {
    const { service, mail } = build([]);

    const summary = await service.notifyTermsUpdated('admin');

    expect(mail.sendTermsUpdatedEmail).not.toHaveBeenCalled();
    expect(summary).toEqual({ version: 3, recipients: 0, enqueued: 0, failed: 0 });
  });
});
