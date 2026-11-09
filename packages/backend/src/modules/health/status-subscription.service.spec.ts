import { BadRequestException, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { StatusSubscriptionService } from './status-subscription.service';

const FRONT = 'https://app.example.com';
const sha = (v: string) => createHash('sha256').update(v).digest('hex');
const HOUR = 3600_000;

function build() {
  // Estado em memória mínimo: simula findUnique/upsert por e-mail.
  const rows = new Map<string, Record<string, any>>();
  const prisma = {
    statusSubscriber: {
      create: jest.fn(async ({ data }: any) => {
        if (rows.has(data.email)) throw Object.assign(new Error('unique'), { code: 'P2002' });
        rows.set(data.email, data);
        return data;
      }),
      // Claim condicional do subscribe (where.email); confirm usa where por hash e só devolve count 1.
      updateMany: jest.fn(async ({ where, data }: any) => {
        const row = where.email ? rows.get(where.email) : undefined;
        if (!where.email) return { count: 1 };
        const sent = row?.confirmationSentAt as Date | undefined;
        const lt = where.OR?.[1]?.confirmationSentAt?.lt as Date | undefined;
        if (!row || row.confirmedAt || (sent && !(lt && sent < lt))) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    auditLog: { create: jest.fn() },
    statusIncident: { create: jest.fn() },
  };
  const mail = {
    sendStatusSubscriptionConfirmationEmail: jest.fn().mockResolvedValue(undefined),
    sendStatusUpdateEmail: jest.fn().mockResolvedValue(undefined),
  };
  const config = { get: (k: string) => (k === 'FRONTEND_URL' ? FRONT : undefined) };
  const service = new StatusSubscriptionService(prisma as never, mail as never, config as never);
  return { service, prisma, mail, rows };
}

describe('StatusSubscriptionService', () => {
  afterEach(() => jest.useRealTimers());

  describe('subscribe', () => {
    it('endereço novo vira linha não confirmada com hash do token e 1 e-mail', async () => {
      const { service, mail, rows } = build();
      jest.useFakeTimers().setSystemTime(new Date('2026-01-01T00:00:00Z'));

      await service.subscribe(' Vitima@Exemplo.com ');

      const row = rows.get('vitima@exemplo.com')!;
      expect(row.confirmedAt ?? null).toBeNull();
      expect(row.confirmExpiresAt).toEqual(new Date(Date.now() + 48 * HOUR));
      expect(mail.sendStatusSubscriptionConfirmationEmail).toHaveBeenCalledTimes(1);
      const [to, url] = mail.sendStatusSubscriptionConfirmationEmail.mock.calls[0];
      expect(to).toBe('vitima@exemplo.com');
      expect(url.startsWith(`${FRONT}/status/confirm?token=`)).toBe(true);
      const token = url.split('token=')[1];
      expect(row.confirmTokenHash).toBe(sha(token));
      expect(JSON.stringify(row)).not.toContain(token);
    });

    it('10 chamadas com caixa variada enviam 1 e-mail e dão respostas iguais', async () => {
      const { service, mail } = build();
      const results = [];
      for (let i = 0; i < 10; i++) {
        results.push(await service.subscribe(i % 2 ? 'A@X.com' : 'a@x.com'));
      }
      expect(mail.sendStatusSubscriptionConfirmationEmail).toHaveBeenCalledTimes(1);
      expect(new Set(results.map((r) => JSON.stringify(r))).size).toBe(1);
    });

    it('reenvio após 1 h rotaciona o token', async () => {
      const { service, mail, rows } = build();
      jest.useFakeTimers().setSystemTime(new Date('2026-01-01T00:00:00Z'));
      await service.subscribe('a@x.com');
      const firstHash = rows.get('a@x.com')!.confirmTokenHash;

      jest.setSystemTime(Date.now() + HOUR + 1000);
      await service.subscribe('a@x.com');

      expect(mail.sendStatusSubscriptionConfirmationEmail).toHaveBeenCalledTimes(2);
      expect(rows.get('a@x.com')!.confirmTokenHash).not.toBe(firstHash);
      expect(rows.get('a@x.com')!.confirmationSentAt).toEqual(new Date());
    });

    it('endereço confirmado não recebe e-mail, nada muda e a resposta é igual', async () => {
      const { service, mail, rows, prisma } = build();
      const fresh = await service.subscribe('novo@x.com');
      rows.set('ok@x.com', { email: 'ok@x.com', confirmedAt: new Date('2025-01-01') });
      mail.sendStatusSubscriptionConfirmationEmail.mockClear();

      const res = await service.subscribe('OK@x.com');

      expect(res).toEqual(fresh);
      expect(mail.sendStatusSubscriptionConfirmationEmail).not.toHaveBeenCalled();
      expect(rows.get('ok@x.com')).toEqual({
        email: 'ok@x.com',
        confirmedAt: new Date('2025-01-01'),
      });
      expect(prisma.statusSubscriber.create).toHaveBeenCalledTimes(2); // novo@ + tentativa em ok@ (P2002)
    });

    it('duas chamadas concorrentes para o mesmo endereço novo enviam 1 e-mail e respondem igual', async () => {
      const { service, mail } = build();
      const results = await Promise.all([
        service.subscribe('a@x.com'),
        service.subscribe('a@x.com'),
      ]);
      expect(mail.sendStatusSubscriptionConfirmationEmail).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(results[0])).toBe(JSON.stringify(results[1]));
    });

    it('duas chamadas concorrentes para pendente fora da janela enviam 1 e-mail', async () => {
      const { service, mail, rows } = build();
      rows.set('a@x.com', {
        email: 'a@x.com',
        confirmationSentAt: new Date(Date.now() - 2 * HOUR),
      });
      await Promise.all([service.subscribe('a@x.com'), service.subscribe('a@x.com')]);
      expect(mail.sendStatusSubscriptionConfirmationEmail).toHaveBeenCalledTimes(1);
    });

    it('falha no envio do e-mail não muda a resposta e o log não tem e-mail nem token', async () => {
      const { service, mail } = build();
      const logSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      mail.sendStatusSubscriptionConfirmationEmail.mockRejectedValue(new Error('smtp'));
      await expect(service.subscribe('a@x.com')).resolves.toHaveProperty('message');
      await new Promise((r) => setImmediate(r)); // deixa o .catch rodar
      expect(logSpy).toHaveBeenCalledTimes(1);
      expect(String(logSpy.mock.calls[0][0])).not.toContain('a@x.com');
      logSpy.mockRestore();
    });

    it('responde sem esperar o SMTP (tempo independente do resultado)', async () => {
      const { service, mail } = build();
      mail.sendStatusSubscriptionConfirmationEmail.mockReturnValue(new Promise(() => undefined));
      const res = await Promise.race([
        service.subscribe('a@x.com'),
        new Promise((r) => setTimeout(() => r('travou'), 200)),
      ]);
      expect(res).toHaveProperty('message');
      expect(mail.sendStatusSubscriptionConfirmationEmail).toHaveBeenCalledTimes(1);
    });
  });

  describe('confirm', () => {
    it('token válido consulta pelo hash, confirma e apaga hash e validade', async () => {
      const { service, prisma } = build();
      jest.useFakeTimers().setSystemTime(new Date('2026-01-01T00:00:00Z'));

      await service.confirm('tok');

      expect(prisma.statusSubscriber.updateMany).toHaveBeenCalledWith({
        where: {
          confirmTokenHash: sha('tok'),
          confirmedAt: null,
          confirmExpiresAt: { gt: new Date() },
        },
        data: { confirmedAt: new Date(), confirmTokenHash: null, confirmExpiresAt: null },
      });
    });

    it('expirado, reutilizado ou inventado dão o mesmo 400', async () => {
      const { service, prisma } = build();
      prisma.statusSubscriber.updateMany.mockResolvedValue({ count: 0 });
      const errors = await Promise.all(
        ['expirado', 'usado', 'inventado'].map((t) => service.confirm(t).catch((e) => e)),
      );
      errors.forEach((e) => expect(e).toBeInstanceOf(BadRequestException));
      expect(new Set(errors.map((e) => e.message)).size).toBe(1);
    });

    it('token vazio dá 400 sem consultar o banco', async () => {
      const { service, prisma } = build();
      await expect(service.confirm('')).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.statusSubscriber.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('unsubscribe', () => {
    it('com token apaga só o inscrito do token', async () => {
      const { service, prisma } = build();
      await service.unsubscribe('abc');
      expect(prisma.statusSubscriber.deleteMany).toHaveBeenCalledWith({
        where: { unsubscribeToken: 'abc' },
      });
    });

    it('sem token dá 400 e não apaga', async () => {
      const { service, prisma } = build();
      await expect(service.unsubscribe('')).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.unsubscribe(undefined as never)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(prisma.statusSubscriber.deleteMany).not.toHaveBeenCalled();
    });
  });

  describe('notifySubscribers', () => {
    let warn: jest.SpyInstance;
    beforeEach(() => {
      warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    });
    afterEach(() => warn.mockRestore());

    const subscribers = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        id: String(i + 1),
        email: `s${i + 1}@x.com`,
        unsubscribeToken: `tk${i + 1}`,
      }));

    it('só consulta confirmados e o link de cancelamento aponta para o frontend', async () => {
      const { service, prisma, mail } = build();
      prisma.statusSubscriber.findMany.mockResolvedValue([
        { id: '1', email: 'a@x.com', unsubscribeToken: 'tk1' },
      ]);

      await service.notifySubscribers('admin', 'msg');

      expect(prisma.statusSubscriber.findMany.mock.calls[0][0].where).toEqual({
        confirmedAt: { not: null },
      });
      expect(mail.sendStatusUpdateEmail).toHaveBeenCalledWith(
        'a@x.com',
        'msg',
        `${FRONT}/status/unsubscribe?token=tk1`,
      );
    });

    it('devolve quantos entraram na fila quando todos entram', async () => {
      const { service, prisma } = build();
      prisma.statusSubscriber.findMany.mockResolvedValueOnce(subscribers(3));

      await expect(service.notifySubscribers('admin', 'msg')).resolves.toEqual({
        notified: 3,
        failed: 0,
      });
    });

    it('lote com 1 falha entre 3 envia 2 e relata 1; um erro não interrompe os demais', async () => {
      const { service, prisma, mail } = build();
      prisma.statusSubscriber.findMany.mockResolvedValueOnce(subscribers(3));
      mail.sendStatusUpdateEmail
        .mockResolvedValueOnce(true)
        .mockRejectedValueOnce(new Error('falhou'))
        .mockResolvedValueOnce(true);

      const summary = await service.notifySubscribers('admin', 'msg');

      expect(mail.sendStatusUpdateEmail).toHaveBeenCalledTimes(3);
      expect(summary).toEqual({ notified: 2, failed: 1 });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0][0])).not.toMatch(/@/);
    });

    it('conta como falha o e-mail que o MailService informa não ter enfileirado (false)', async () => {
      const { service, prisma, mail } = build();
      prisma.statusSubscriber.findMany.mockResolvedValueOnce(subscribers(2));
      mail.sendStatusUpdateEmail.mockResolvedValueOnce(false).mockResolvedValueOnce(true);

      await expect(service.notifySubscribers('admin', 'msg')).resolves.toEqual({
        notified: 1,
        failed: 1,
      });
    });
  });

  describe('createIncident', () => {
    const incident = { id: 'i1', title: 'Queda', message: 'Voltamos já', severity: 'MINOR' };

    it('cria o incidente, avisa os inscritos e devolve o resumo junto', async () => {
      const { service, prisma, mail } = build();
      prisma.statusIncident.create.mockResolvedValue(incident);
      prisma.statusSubscriber.findMany.mockResolvedValueOnce([
        { id: '1', email: 'a@x.com', unsubscribeToken: 'tk1' },
      ]);

      const result = await service.createIncident('admin', 'Queda', 'Voltamos já', 'MINOR');

      expect(result).toEqual({ ...incident, notification: { notified: 1, failed: 0 } });
      expect(mail.sendStatusUpdateEmail).toHaveBeenCalledWith(
        'a@x.com',
        'Queda: Voltamos já',
        `${FRONT}/status/unsubscribe?token=tk1`,
      );
    });

    it('falha ao avisar os inscritos não vira erro depois de criar o incidente (repetir criaria outro)', async () => {
      const { service, prisma } = build();
      const logSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      prisma.statusIncident.create.mockResolvedValue(incident);
      prisma.statusSubscriber.findMany.mockRejectedValue(new Error('conexão perdida para a@x.com'));

      const result = await service.createIncident('admin', 'Queda', 'Voltamos já');

      expect(result).toEqual({
        ...incident,
        notification: { notified: 0, failed: 0, aborted: true },
      });
      expect(prisma.statusIncident.create).toHaveBeenCalledTimes(1);
      expect(logSpy).toHaveBeenCalledTimes(1);
      expect(String(logSpy.mock.calls[0][0])).not.toContain('a@x.com');
      logSpy.mockRestore();
    });
  });
});
