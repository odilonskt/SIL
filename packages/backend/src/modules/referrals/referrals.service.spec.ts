import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../shared/prisma/prisma.service';
import { REFERRAL_CODE_REGEX, generateReferralCode } from './referral-code.util';
import { ReferralsService } from './referrals.service';

const p2002 = () => Object.assign(new Error('unique'), { code: 'P2002' });

function build(env: Record<string, unknown> = { REFERRAL_DISCOUNT_PERCENT: 10 }) {
  const prisma = {
    referralCode: { findUnique: jest.fn(), create: jest.fn() },
    referralSignup: { findUnique: jest.fn(), count: jest.fn() },
    referralConversion: { findUnique: jest.fn(), count: jest.fn(), upsert: jest.fn() },
    payment: { findFirst: jest.fn() },
    auditLog: { create: jest.fn() },
  };
  const config = { get: jest.fn((k: string) => env[k]) };
  const service = new ReferralsService(
    prisma as unknown as PrismaService,
    config as unknown as ConfigService,
  );
  return { prisma, service };
}

describe('generateReferralCode', () => {
  it('gera 8 caracteres do alfabeto sem ambíguos e não sequenciais', () => {
    const codes = new Set(Array.from({ length: 200 }, generateReferralCode));
    expect(codes.size).toBeGreaterThan(195);
    for (const c of codes) {
      expect(c).toMatch(REFERRAL_CODE_REGEX);
      expect(c).not.toMatch(/[01OIL]/);
    }
  });
});

describe('ReferralsService', () => {
  describe('getOrCreateCode', () => {
    it('devolve o mesmo código existente sem criar outro', async () => {
      const { prisma, service } = build();
      prisma.referralCode.findUnique.mockResolvedValue({ id: 'c1', code: 'ABCDEFGH' });
      await expect(service.getOrCreateCode('u1')).resolves.toMatchObject({ code: 'ABCDEFGH' });
      expect(prisma.referralCode.create).not.toHaveBeenCalled();
    });

    it('cria sob demanda com código de 8 caracteres', async () => {
      const { prisma, service } = build();
      prisma.referralCode.findUnique.mockResolvedValue(null);
      prisma.referralCode.create.mockImplementation(async ({ data }) => ({ id: 'c1', ...data }));
      const created = await service.getOrCreateCode('u1');
      expect(created.code).toMatch(REFERRAL_CODE_REGEX);
      expect(created.userId).toBe('u1');
    });

    it('tenta outro código em colisão e nunca cria duplicado', async () => {
      const { prisma, service } = build();
      prisma.referralCode.findUnique.mockResolvedValue(null);
      prisma.referralCode.create
        .mockRejectedValueOnce(p2002())
        .mockImplementationOnce(async ({ data }) => ({ id: 'c1', ...data }));
      await expect(service.getOrCreateCode('u1')).resolves.toMatchObject({ id: 'c1' });
      expect(prisma.referralCode.create).toHaveBeenCalledTimes(2);
    });

    it('criação paralela do mesmo usuário devolve o código já criado', async () => {
      const { prisma, service } = build();
      prisma.referralCode.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'c9', code: 'ZZZZZZZZ' });
      prisma.referralCode.create.mockRejectedValue(p2002());
      await expect(service.getOrCreateCode('u1')).resolves.toMatchObject({ id: 'c9' });
    });

    it('propaga erro que não é de unicidade', async () => {
      const { prisma, service } = build();
      prisma.referralCode.findUnique.mockResolvedValue(null);
      prisma.referralCode.create.mockRejectedValue(new Error('db down'));
      await expect(service.getOrCreateCode('u1')).rejects.toThrow('db down');
    });
  });

  describe('getMine', () => {
    it('só conta o código do próprio usuário e monta o link com FRONTEND_URL', async () => {
      const { prisma, service } = build({ FRONTEND_URL: 'https://app.example.com' });
      prisma.referralCode.findUnique.mockResolvedValue({ id: 'c1', code: 'ABCDEFGH' });
      prisma.referralSignup.count.mockResolvedValue(3);
      prisma.referralConversion.count.mockResolvedValue(1);
      await expect(service.getMine('u1')).resolves.toEqual({
        code: 'ABCDEFGH',
        link: 'https://app.example.com/register?ref=ABCDEFGH',
        signups: 3,
        conversions: 1,
      });
      expect(prisma.referralCode.findUnique).toHaveBeenCalledWith({ where: { userId: 'u1' } });
      expect(prisma.referralSignup.count).toHaveBeenCalledWith({
        where: { referralCodeId: 'c1' },
      });
      expect(prisma.referralConversion.count).toHaveBeenCalledWith({
        where: { referralCodeId: 'c1' },
      });
    });
  });

  describe('validate', () => {
    it('inexistente e inativo devolvem exatamente a mesma resposta', async () => {
      const { prisma, service } = build();
      prisma.referralCode.findUnique.mockResolvedValueOnce(null);
      const missing = await service.validate('ABCDEFGH');
      prisma.referralCode.findUnique.mockResolvedValueOnce({ active: false });
      const inactive = await service.validate('ABCDEFGH');
      expect(missing).toEqual({ valid: false });
      expect(inactive).toEqual(missing);
    });

    it('ativo devolve só { valid: true }, sem dados do dono', async () => {
      const { prisma, service } = build();
      prisma.referralCode.findUnique.mockResolvedValue({ active: true });
      await expect(service.validate('ABCDEFGH')).resolves.toEqual({ valid: true });
      expect(prisma.referralCode.findUnique).toHaveBeenCalledWith({
        where: { code: 'ABCDEFGH' },
        select: { active: true },
      });
    });
  });

  describe('acceptedPaidCents', () => {
    const plan = { priceInCents: 10000 };

    it('usa o cliente recebido (tx) e não o prisma padrão: não toma 2ª conexão do pool', async () => {
      const { prisma, service } = build({ REFERRAL_DISCOUNT_PERCENT: 10 });
      const tx = { referralSignup: { findUnique: jest.fn().mockResolvedValue({ id: 's1' }) } };

      await expect(service.acceptedPaidCents('u1', plan, tx as never)).resolves.toEqual([
        10000, 9000,
      ]);

      expect(tx.referralSignup.findUnique).toHaveBeenCalledWith({
        where: { referredUserId: 'u1' },
        select: { id: true },
      });
      expect(prisma.referralSignup.findUnique).not.toHaveBeenCalled();
    });

    it('sem cliente recebido, lê pelo prisma padrão; sem indicação só o preço cheio', async () => {
      const { prisma, service } = build();
      prisma.referralSignup.findUnique.mockResolvedValue(null);

      await expect(service.acceptedPaidCents('u1', plan)).resolves.toEqual([10000]);
      expect(prisma.referralSignup.findUnique).toHaveBeenCalledTimes(1);
    });
  });

  describe('referralDiscountFor', () => {
    const plan = { priceInCents: 10000 };
    const eligible = (prisma: ReturnType<typeof build>['prisma']) => {
      prisma.referralSignup.findUnique.mockResolvedValue({ id: 's1' });
      prisma.referralConversion.findUnique.mockResolvedValue(null);
      prisma.payment.findFirst.mockResolvedValue(null);
    };

    it('primeira compra de indicado recebe o percentual do env', async () => {
      const { prisma, service } = build({ REFERRAL_DISCOUNT_PERCENT: 10 });
      eligible(prisma);
      await expect(service.referralDiscountFor('u1', plan)).resolves.toEqual({
        discountCents: 1000,
        finalCents: 9000,
      });
    });

    it('usa o percentual configurado', async () => {
      const { prisma, service } = build({ REFERRAL_DISCOUNT_PERCENT: 25 });
      eligible(prisma);
      expect((await service.referralDiscountFor('u1', plan)).finalCents).toBe(7500);
    });

    it('sem indicação: preço cheio', async () => {
      const { prisma, service } = build();
      prisma.referralSignup.findUnique.mockResolvedValue(null);
      await expect(service.referralDiscountFor('u1', plan)).resolves.toEqual({
        discountCents: 0,
        finalCents: 10000,
      });
    });

    it('já tem conversão: preço cheio', async () => {
      const { prisma, service } = build();
      eligible(prisma);
      prisma.referralConversion.findUnique.mockResolvedValue({ id: 'cv' });
      expect((await service.referralDiscountFor('u1', plan)).discountCents).toBe(0);
    });

    it('já tem pagamento confirmado: preço cheio (só primeira compra)', async () => {
      const { prisma, service } = build();
      eligible(prisma);
      prisma.payment.findFirst.mockResolvedValue({ id: 'pay' });
      expect((await service.referralDiscountFor('u1', plan)).discountCents).toBe(0);
      expect(prisma.payment.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 'u1', status: 'CONFIRMED', kind: 'PLAN' } }),
      );
    });

    it('comprar pacote de posts não gasta o desconto da primeira assinatura (só pagamento de PLANO conta)', async () => {
      const { prisma, service } = build();
      eligible(prisma);
      prisma.payment.findFirst.mockResolvedValue(null);
      expect((await service.referralDiscountFor('u1', plan)).discountCents).toBeGreaterThan(0);
      const call = prisma.payment.findFirst.mock.calls[0][0] as { where: { kind: string } };
      expect(call.where.kind).toBe('PLAN');
    });
  });

  describe('recordConversion', () => {
    const input = {
      userId: 'u1',
      paymentId: 'pay1',
      planId: 'plan1',
      planPriceInCents: 10000,
      paidCents: 9000,
    };

    it('upsert por paymentId com desconto = preço do plano - valor pago', async () => {
      const { prisma, service } = build();
      prisma.referralSignup.findUnique.mockResolvedValue({ referralCodeId: 'c1' });
      await service.recordConversion(input);
      expect(prisma.referralConversion.upsert).toHaveBeenCalledWith({
        where: { paymentId: 'pay1' },
        update: {},
        create: {
          paymentId: 'pay1',
          referredUserId: 'u1',
          referralCodeId: 'c1',
          planId: 'plan1',
          amountCents: 9000,
          discountCents: 1000,
        },
      });
    });

    it('sem indicação não registra nada', async () => {
      const { prisma, service } = build();
      prisma.referralSignup.findUnique.mockResolvedValue(null);
      await service.recordConversion(input);
      expect(prisma.referralConversion.upsert).not.toHaveBeenCalled();
    });

    it('violação de unique (corrida ou 2o pagamento) é absorvida', async () => {
      const { prisma, service } = build();
      prisma.referralSignup.findUnique.mockResolvedValue({ referralCodeId: 'c1' });
      prisma.referralConversion.upsert.mockRejectedValue(p2002());
      await expect(service.recordConversion(input)).resolves.toBeUndefined();
    });

    it('corrida: P2002 de outro paymentId com desconto grava o aviso, sem conversão extra', async () => {
      const { prisma, service } = build();
      prisma.referralSignup.findUnique.mockResolvedValue({ referralCodeId: 'c1' });
      prisma.referralConversion.upsert.mockRejectedValue(p2002());
      prisma.referralConversion.findUnique.mockResolvedValue({ paymentId: 'vencedor' });
      await service.recordConversion(input);
      expect(prisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ action: 'REFERRAL_DISCOUNT_REUSED', entityId: 'pay1' }),
      });
    });

    it('P2002 do MESMO paymentId (webhook repetido) não grava aviso', async () => {
      const { prisma, service } = build();
      prisma.referralSignup.findUnique.mockResolvedValue({ referralCodeId: 'c1' });
      prisma.referralConversion.upsert.mockRejectedValue(p2002());
      prisma.referralConversion.findUnique.mockResolvedValue({ paymentId: 'pay1' });
      await service.recordConversion(input);
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });

    it('outro erro propaga', async () => {
      const { prisma, service } = build();
      prisma.referralSignup.findUnique.mockResolvedValue({ referralCodeId: 'c1' });
      prisma.referralConversion.upsert.mockRejectedValue(new Error('db'));
      await expect(service.recordConversion(input)).rejects.toThrow('db');
    });

    it('desconto nunca fica negativo', async () => {
      const { prisma, service } = build();
      prisma.referralSignup.findUnique.mockResolvedValue({ referralCodeId: 'c1' });
      await service.recordConversion({ ...input, paidCents: 12000 });
      expect(prisma.referralConversion.upsert.mock.calls[0][0].create.discountCents).toBe(0);
    });
  });
});
