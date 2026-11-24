import { ConfigService } from '@nestjs/config';
import { NotificationsService } from '../notifications/notifications.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { PaymentReconciliationService } from './payment-reconciliation.service';
import { MercadoPagoProvider } from './providers/mercadopago.provider';

// Relógio simulado: nada depende do relógio real nem da API real do Mercado Pago.
const NOW = new Date('2026-11-06T12:00:00.000Z');
const OLD = '2026-11-05T12:00:00.000Z'; // fora do período de carência
const RECENT = '2026-11-06T11:50:00.000Z'; // 10 min: webhook ainda pode estar em trânsito

const remote = (overrides: Record<string, unknown> = {}) => ({
  id: 1001,
  status: 'approved',
  transaction_amount: 99,
  currency_id: 'BRL',
  external_reference: 'user-1:plan-1:chk-1',
  date_created: OLD,
  date_last_updated: OLD,
  ...overrides,
});

function build(remotePayments: unknown[], days?: number, truncated = false) {
  const prisma = {
    payment: {
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    auditLog: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn() },
    user: { findMany: jest.fn().mockResolvedValue([{ id: 'admin-1' }, { id: 'admin-2' }]) },
  };
  const provider = {
    searchPayments: jest.fn().mockResolvedValue({ payments: remotePayments, truncated }),
  };
  const notifications = { create: jest.fn() };
  const planAccess = { expireOverdueSubscriptions: jest.fn().mockResolvedValue({ expired: 0 }) };
  const config = { get: jest.fn((k: string) => (k === 'RECONCILE_DAYS' ? days : undefined)) };
  const service = new PaymentReconciliationService(
    prisma as unknown as PrismaService,
    config as unknown as ConfigService,
    provider as unknown as MercadoPagoProvider,
    notifications as unknown as NotificationsService,
    planAccess as unknown as PlanAccessService,
  );
  return { prisma, provider, notifications, planAccess, service };
}

describe('PaymentReconciliationService', () => {
  it('teto de páginas atingido: warn, AuditLog PAYMENT_RECONCILIATION_TRUNCATED e truncated no resultado', async () => {
    const { prisma, service } = build([remote()], undefined, true);
    const warn = jest.spyOn(service['logger'], 'warn').mockImplementation(() => undefined);

    const summary = await service.reconcile(NOW);

    expect(summary.truncated).toBe(true);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('truncada'));
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: {
        action: 'PAYMENT_RECONCILIATION_TRUNCATED',
        entity: 'Payment',
        entityId: '2026-11-03T12:00:00.000Z..2026-11-06T12:00:00.000Z',
      },
    });
    // O que veio continua sendo reconciliado normalmente.
    expect(summary.checked).toBe(1);
  });

  it('janela completa: nenhum registro nem aviso de truncamento', async () => {
    const { prisma, service } = build([remote()]);
    const warn = jest.spyOn(service['logger'], 'warn').mockImplementation(() => undefined);

    const summary = await service.reconcile(NOW);

    expect(summary.truncated).toBe(false);
    expect(warn).not.toHaveBeenCalledWith(expect.stringContaining('truncada'));
    expect(prisma.auditLog.create).not.toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'PAYMENT_RECONCILIATION_TRUNCATED' }),
    });
  });

  it('detecta pagamento aprovado no provedor sem Payment local: registra e notifica ADMINs', async () => {
    const { prisma, notifications, service } = build([remote()]);

    const summary = await service.reconcile(NOW);

    expect(summary).toEqual({
      checked: 1,
      findings: 1,
      newFindings: 1,
      notifiedAdmins: 2,
      truncated: false,
    });
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: { action: 'PAYMENT_RECONCILIATION_MISSING_LOCAL', entity: 'Payment', entityId: '1001' },
    });
    expect(notifications.create).toHaveBeenCalledTimes(2);
    expect(notifications.create).toHaveBeenCalledWith(
      'admin-1',
      expect.objectContaining({
        type: 'PAYMENT_RECONCILIATION',
        message: expect.stringContaining('1001 (MISSING_LOCAL)'),
      }),
    );
  });

  it('a notificação carrega só ids e tipo: nunca e-mail, valor ou external_reference', async () => {
    const { notifications, service } = build([remote({ payer: { email: 'pessoa@exemplo.com' } })]);

    await service.reconcile(NOW);

    const payload = JSON.stringify(notifications.create.mock.calls[0]);
    expect(payload).not.toContain('pessoa@exemplo.com');
    expect(payload).not.toContain('user-1');
  });

  it('pedido por janela: consulta os últimos RECONCILE_DAYS dias', async () => {
    const { provider, service } = build([], 7);

    await service.reconcile(NOW);

    expect(provider.searchPayments).toHaveBeenCalledWith({
      beginDate: new Date('2026-10-30T12:00:00.000Z'),
      endDate: NOW,
    });
  });

  it('sem RECONCILE_DAYS usa 3 dias', async () => {
    const { provider, service } = build([]);
    await service.reconcile(NOW);
    expect(provider.searchPayments.mock.calls[0][0].beginDate).toEqual(
      new Date('2026-11-03T12:00:00.000Z'),
    );
  });

  it('webhook perdido com Payment ainda PENDING do checkout (3º segmento) vira STATUS_MISMATCH', async () => {
    const { prisma, service } = build([remote()]);
    prisma.payment.findFirst.mockResolvedValue({ id: 'chk-1' });

    await service.reconcile(NOW);

    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'PAYMENT_RECONCILIATION_STATUS_MISMATCH' }),
    });
  });

  it('status divergente: aprovado no provedor, local não CONFIRMED', async () => {
    const { prisma, service } = build([remote()]);
    prisma.payment.findUnique.mockResolvedValue({ status: 'PENDING', amount: 99 });

    await service.reconcile(NOW);

    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'PAYMENT_RECONCILIATION_STATUS_MISMATCH' }),
    });
  });

  it.each(['refunded', 'charged_back'])(
    'estornado no provedor (%s) e ainda CONFIRMED localmente é divergência',
    async (status) => {
      const { prisma, service } = build([remote({ status })]);
      prisma.payment.findUnique.mockResolvedValue({ status: 'CONFIRMED', amount: 99 });

      const summary = await service.reconcile(NOW);

      expect(summary.newFindings).toBe(1);
      expect(prisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ action: 'PAYMENT_RECONCILIATION_STATUS_MISMATCH' }),
      });
    },
  );

  it('estornado no provedor e já REFUNDED localmente não é divergência', async () => {
    const { prisma, service } = build([remote({ status: 'refunded' })]);
    prisma.payment.findUnique.mockResolvedValue({ status: 'REFUNDED', amount: 99 });

    expect((await service.reconcile(NOW)).findings).toBe(0);
  });

  it('valor divergente entre provedor e Payment local', async () => {
    const { prisma, service } = build([remote({ transaction_amount: 99 })]);
    prisma.payment.findUnique.mockResolvedValue({ status: 'CONFIRMED', amount: 50 });

    await service.reconcile(NOW);

    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'PAYMENT_RECONCILIATION_AMOUNT_MISMATCH' }),
    });
  });

  it('pagamento em dia (CONFIRMED, mesmo valor) não gera nada nem notificação', async () => {
    const { prisma, notifications, service } = build([remote()]);
    prisma.payment.findUnique.mockResolvedValue({ status: 'CONFIRMED', amount: 99 });

    const summary = await service.reconcile(NOW);

    expect(summary).toEqual({
      checked: 1,
      findings: 0,
      newFindings: 0,
      notifiedAdmins: 0,
      truncated: false,
    });
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
    expect(notifications.create).not.toHaveBeenCalled();
  });

  it('diferença de centavos de ponto flutuante dentro da tolerância não é divergência', async () => {
    const { prisma, service } = build([remote({ transaction_amount: 19.9 })]);
    prisma.payment.findUnique.mockResolvedValue({
      status: 'CONFIRMED',
      amount: 19.900000000000002,
    });

    expect((await service.reconcile(NOW)).findings).toBe(0);
  });

  it('período de carência: pagamento atualizado há 10 min ainda pode ter webhook em trânsito', async () => {
    const { prisma, service } = build([remote({ date_last_updated: RECENT })]);

    const summary = await service.reconcile(NOW);

    expect(summary.checked).toBe(0);
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it.each(['pending', 'in_process', 'rejected', 'cancelled'])(
    'status não terminal %s no provedor nunca é "perdido"',
    async (status) => {
      const { service } = build([remote({ status })]);
      expect((await service.reconcile(NOW)).findings).toBe(0);
    },
  );

  it('ignora cobranças que não são deste sistema (external_reference fora da convenção)', async () => {
    const { prisma, service } = build([
      remote({ external_reference: null }),
      remote({ id: 2, external_reference: 'pedido-123' }),
    ]);

    const summary = await service.reconcile(NOW);

    expect(summary.checked).toBe(0);
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('idempotente: divergência já registrada não duplica o registro nem renotifica', async () => {
    const { prisma, notifications, service } = build([remote()]);
    prisma.auditLog.findFirst.mockResolvedValue({ id: 'ja-registrado' });

    const summary = await service.reconcile(NOW);

    expect(summary).toEqual({
      checked: 1,
      findings: 1,
      newFindings: 0,
      notifiedAdmins: 0,
      truncated: false,
    });
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
    expect(notifications.create).not.toHaveBeenCalled();
  });

  it('falha na notificação não grava o AuditLog: o retry do job ainda avisa os ADMIN', async () => {
    const { prisma, notifications, service } = build([remote()]);
    notifications.create.mockRejectedValueOnce(new Error('notificações fora do ar'));

    await expect(service.reconcile(NOW)).rejects.toThrow('notificações fora do ar');
    expect(prisma.auditLog.create).not.toHaveBeenCalled();

    // Retry (BullMQ): a divergência continua nova, é notificada e só então registrada.
    const retry = await service.reconcile(NOW);

    expect(retry).toMatchObject({ newFindings: 1, notifiedAdmins: 2 });
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
    expect(notifications.create).toHaveBeenCalledTimes(3); // 1 que falhou + 2 ADMIN no retry
  });

  it('nunca corrige sozinha: só lê Payment e escreve AuditLog/notificação', async () => {
    const { prisma, service } = build([remote()]);
    Object.assign(prisma.payment, { update: jest.fn(), upsert: jest.fn(), create: jest.fn() });

    await service.reconcile(NOW);

    const payment = prisma.payment as unknown as Record<string, jest.Mock>;
    expect(payment.update).not.toHaveBeenCalled();
    expect(payment.upsert).not.toHaveBeenCalled();
    expect(payment.create).not.toHaveBeenCalled();
  });

  it('muitas divergências: a mensagem lista até 10 ids e resume o resto', async () => {
    const many = Array.from({ length: 12 }, (_, i) => remote({ id: 2000 + i }));
    const { notifications, service } = build(many);

    await service.reconcile(NOW);

    const message = notifications.create.mock.calls[0][1].message as string;
    expect(message).toContain('12 pagamento(s)');
    expect(message).toContain('e mais 2');
    expect(message).not.toContain('2011');
  });

  it('falha da API do provedor sobe (BullMQ retenta) sem registrar nada', async () => {
    const { prisma, provider, service } = build([]);
    provider.searchPayments.mockRejectedValue(new Error('API fora'));

    await expect(service.reconcile(NOW)).rejects.toThrow('API fora');
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  describe('expirePending (checkout Stripe vencido)', () => {
    function buildExpiry(count: number) {
      const { prisma, service } = build([]);
      const payment = { updateMany: jest.fn().mockResolvedValue({ count }) };
      (prisma as unknown as { payment: unknown }).payment = payment;
      return { payment, service };
    }

    it('só PENDING com expiresAt no passado vira EXPIRED (Mercado Pago, confirmados e no prazo ficam)', async () => {
      const { payment, service } = buildExpiry(3);

      const result = await service.expirePending(NOW);

      expect(result).toEqual({ expired: 3, expiredSubscriptions: 0 });
      expect(payment.updateMany).toHaveBeenCalledWith({
        where: { status: 'PENDING', expiresAt: { lt: NOW } },
        data: { status: 'EXPIRED' },
      });
    });

    it('vale para qualquer tipo de pagamento: só o status muda, nada de plano nem de saldo (pacote incluso)', async () => {
      const { payment, service } = buildExpiry(1);

      await service.expirePending(NOW);

      const [call] = payment.updateMany.mock.calls[0] as [
        { where: Record<string, unknown>; data: Record<string, unknown> },
      ];
      expect(Object.keys(call.where).sort()).toEqual(['expiresAt', 'status']);
      expect(call.data).toEqual({ status: 'EXPIRED' });
    });

    it('rebaixa assinaturas pagas vencidas no mesmo job (#93)', async () => {
      const { prisma, planAccess, service } = build([]);
      (prisma as unknown as { payment: unknown }).payment = {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      };
      planAccess.expireOverdueSubscriptions.mockResolvedValue({ expired: 2 });

      await expect(service.expirePending(NOW)).resolves.toEqual({
        expired: 0,
        expiredSubscriptions: 2,
      });
      expect(planAccess.expireOverdueSubscriptions).toHaveBeenCalledWith(NOW);
    });

    it('é idempotente: sem vencidos devolve 0', async () => {
      const { service } = buildExpiry(0);
      await expect(service.expirePending(NOW)).resolves.toEqual({ expired: 0, expiredSubscriptions: 0 });
    });
  });
});
