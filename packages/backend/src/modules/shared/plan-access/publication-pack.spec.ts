import { Prisma } from '../../../../generated/prisma/client';
import {
  consumePublicationPack,
  getPublicationPackBalance,
  grantPublicationPack,
  packExpiry,
  PublicationPackDb,
  restorePublicationPack,
  revokePublicationPack,
} from './publication-pack';

const NOW = new Date('2026-11-16T12:00:00.000Z');

describe('publication-pack', () => {
  let credit: {
    create: jest.Mock;
    findFirst: jest.Mock;
    updateMany: jest.Mock;
    aggregate: jest.Mock;
  };
  let db: PublicationPackDb;

  beforeEach(() => {
    credit = {
      create: jest.fn().mockResolvedValue({}),
      findFirst: jest.fn(),
      updateMany: jest.fn(),
      aggregate: jest.fn(),
    };
    db = { publicationPackCredit: credit } as unknown as PublicationPackDb;
  });

  describe('packExpiry', () => {
    it('months12 vence 12 meses depois', () => {
      expect(packExpiry(NOW, 'months12').toISOString()).toBe('2027-11-16T12:00:00.000Z');
    });

    it('months1 vence no mesmo dia e hora do mês seguinte (UTC)', () => {
      expect(packExpiry(NOW, 'months1').toISOString()).toBe('2026-12-16T12:00:00.000Z');
      expect(packExpiry(new Date('2026-12-20T08:30:15Z'), 'months1').toISOString()).toBe(
        '2027-01-20T08:30:15.000Z',
      );
    });

    it('months1 em fim de mês trava no último dia do mês seguinte (31/01 -> 28/02, ano bissexto 29/02)', () => {
      expect(packExpiry(new Date('2027-01-31T10:00:00Z'), 'months1').toISOString()).toBe(
        '2027-02-28T10:00:00.000Z',
      );
      expect(packExpiry(new Date('2028-01-31T10:00:00Z'), 'months1').toISOString()).toBe(
        '2028-02-29T10:00:00.000Z',
      );
      expect(packExpiry(new Date('2026-03-31T10:00:00Z'), 'months1').toISOString()).toBe(
        '2026-04-30T10:00:00.000Z',
      );
      expect(packExpiry(new Date('2026-12-31T23:59:59Z'), 'months1').toISOString()).toBe(
        '2027-01-31T23:59:59.000Z',
      );
    });
  });

  describe('grantPublicationPack', () => {
    it('credita o pacote inteiro como saldo, com a validade escolhida', async () => {
      await expect(
        grantPublicationPack(db, {
          userId: 'u1',
          quantity: 250,
          paymentId: 'pay-1',
          validity: 'months12',
          now: NOW,
        }),
      ).resolves.toEqual({ granted: true });
      expect(credit.create.mock.calls[0][0].data).toEqual({
        userId: 'u1',
        quantity: 250,
        remaining: 250,
        expiresAt: new Date('2027-11-16T12:00:00.000Z'),
        paymentId: 'pay-1',
      });
    });

    it('é idempotente: o mesmo pagamento (webhook repetido) não credita de novo', async () => {
      credit.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('unique', { code: 'P2002', clientVersion: 'x' }),
      );
      await expect(
        grantPublicationPack(db, {
          userId: 'u1',
          quantity: 250,
          paymentId: 'pay-1',
          validity: 'months12',
        }),
      ).resolves.toEqual({ granted: false });
    });

    it('outro erro do banco não é engolido', async () => {
      credit.create.mockRejectedValue(new Error('db fora'));
      await expect(
        grantPublicationPack(db, { userId: 'u1', quantity: 5, validity: 'months12' }),
      ).rejects.toThrow('db fora');
    });

    it.each([0, -3, 1.5])('recusa quantidade inválida (%s)', async (quantity) => {
      await expect(
        grantPublicationPack(db, { userId: 'u1', quantity, validity: 'months12' }),
      ).rejects.toThrow(RangeError);
      expect(credit.create).not.toHaveBeenCalled();
    });
  });

  describe('consumePublicationPack', () => {
    it('gasta 1 do pacote que vence primeiro, só do próprio usuário e só se válido', async () => {
      credit.findFirst.mockResolvedValue({ id: 'c1' });
      credit.updateMany.mockResolvedValue({ count: 1 });

      await expect(consumePublicationPack(db, 'u1', NOW)).resolves.toBe(true);

      expect(credit.findFirst.mock.calls[0][0]).toMatchObject({
        where: { userId: 'u1', remaining: { gt: 0 }, expiresAt: { gt: NOW } },
        orderBy: { expiresAt: 'asc' },
      });
      expect(credit.updateMany.mock.calls[0][0]).toEqual({
        where: { id: 'c1', userId: 'u1', remaining: { gt: 0 }, expiresAt: { gt: NOW } },
        data: { remaining: { decrement: 1 } },
      });
    });

    it('sem pacote válido devolve false e não escreve', async () => {
      credit.findFirst.mockResolvedValue(null);
      await expect(consumePublicationPack(db, 'u1', NOW)).resolves.toBe(false);
      expect(credit.updateMany).not.toHaveBeenCalled();
    });

    it('perdeu a corrida (count 0): tenta o próximo pacote em vez de gastar duas vezes', async () => {
      credit.findFirst.mockResolvedValueOnce({ id: 'c1' }).mockResolvedValueOnce({ id: 'c2' });
      credit.updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 });

      await expect(consumePublicationPack(db, 'u1', NOW)).resolves.toBe(true);

      expect(credit.updateMany.mock.calls[1][0].where.id).toBe('c2');
    });

    it('desiste depois de 3 corridas perdidas, sem ficar em laço', async () => {
      credit.findFirst.mockResolvedValue({ id: 'c1' });
      credit.updateMany.mockResolvedValue({ count: 0 });

      await expect(consumePublicationPack(db, 'u1', NOW)).resolves.toBe(false);
      expect(credit.updateMany).toHaveBeenCalledTimes(3);
    });
  });

  describe('getPublicationPackBalance', () => {
    it('soma só o saldo válido do usuário', async () => {
      credit.aggregate.mockResolvedValue({ _sum: { remaining: 240 } });
      await expect(getPublicationPackBalance(db, 'u1', NOW)).resolves.toBe(240);
      expect(credit.aggregate.mock.calls[0][0].where).toEqual({
        userId: 'u1',
        remaining: { gt: 0 },
        expiresAt: { gt: NOW },
      });
    });

    it('sem pacote o saldo é 0', async () => {
      credit.aggregate.mockResolvedValue({ _sum: { remaining: null } });
      await expect(getPublicationPackBalance(db, 'u1', NOW)).resolves.toBe(0);
    });
  });

  describe('revokePublicationPack', () => {
    it('zera o saldo restante e guarda quanto foi zerado, com compare-and-set no valor lido', async () => {
      credit.findFirst.mockResolvedValue({ id: 'c1', remaining: 180 });
      credit.updateMany.mockResolvedValue({ count: 1 });

      await expect(revokePublicationPack(db, 'pay-1')).resolves.toEqual({ revoked: true });

      expect(credit.findFirst.mock.calls[0][0].where).toEqual({
        paymentId: 'pay-1',
        remaining: { gt: 0 },
      });
      expect(credit.updateMany.mock.calls[0][0]).toEqual({
        where: { id: 'c1', remaining: 180 },
        data: { remaining: 0, revokedQuantity: { increment: 180 } },
      });
    });

    it('pagamento sem pacote (ou já zerado) não faz nada', async () => {
      credit.findFirst.mockResolvedValue(null);
      await expect(revokePublicationPack(db, 'pay-2')).resolves.toEqual({ revoked: false });
      expect(credit.updateMany).not.toHaveBeenCalled();
    });

    it('uma publicação concorrente mudou o saldo: relê e guarda o valor certo', async () => {
      credit.findFirst
        .mockResolvedValueOnce({ id: 'c1', remaining: 180 })
        .mockResolvedValueOnce({ id: 'c1', remaining: 179 });
      credit.updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 });

      await expect(revokePublicationPack(db, 'pay-1')).resolves.toEqual({ revoked: true });

      expect(credit.updateMany.mock.calls[1][0].data.revokedQuantity).toEqual({ increment: 179 });
    });
  });

  describe('restorePublicationPack', () => {
    it('devolve só o saldo guardado na revogação e zera o guardado', async () => {
      credit.findFirst.mockResolvedValue({ id: 'c1', revokedQuantity: 180 });
      credit.updateMany.mockResolvedValue({ count: 1 });

      await expect(restorePublicationPack(db, 'pay-1')).resolves.toEqual({ restored: 180 });

      expect(credit.updateMany.mock.calls[0][0]).toEqual({
        where: { id: 'c1', revokedQuantity: 180 },
        data: { remaining: { increment: 180 }, revokedQuantity: 0 },
      });
    });

    it('sem saldo guardado (nunca revogado ou já restaurado) não devolve nada', async () => {
      credit.findFirst.mockResolvedValue(null);
      await expect(restorePublicationPack(db, 'pay-1')).resolves.toEqual({ restored: 0 });
      expect(credit.updateMany).not.toHaveBeenCalled();
    });
  });
});
