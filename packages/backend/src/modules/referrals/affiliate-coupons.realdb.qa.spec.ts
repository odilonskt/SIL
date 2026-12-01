// QA com banco REAL (migrations aplicadas). Só roda com QA_REAL_DB_URL apontando para um Postgres descartável:
//   QA_REAL_DB_URL=postgresql://postgres:qa@127.0.0.1:55432/qa yarn test affiliate-coupons.realdb
import { Logger } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../../generated/prisma/client';
import { CampaignsService } from '../campaigns/campaigns.service';
import { CouponsService } from '../coupons/coupons.service';
import { ReferralsService } from './referrals.service';

const url = process.env.QA_REAL_DB_URL;
const d = url ? describe : describe.skip;

d('affiliate-coupons (banco real)', () => {
  let prisma: PrismaClient;
  let referrals: ReferralsService;
  const tag = `qa${Date.now()}`;
  const mk = (n: string) => prisma.user.create({ data: { name: n, email: `${tag}-${n}@qa.test` } });

  beforeAll(async () => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    referrals = new ReferralsService(prisma as never, { get: () => undefined } as never);
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function setup() {
    const referrer = await mk(`ref${Math.random()}`);
    const referred = await mk(`red${Math.random()}`);
    const code = await referrals.getOrCreateCode(referrer.id);
    await prisma.referralSignup.create({
      data: { referredUserId: referred.id, referralCodeId: code.id },
    });
    return { referrer, referred, code };
  }
  const pay = (userId: string, ext: string) =>
    prisma.payment.create({
      data: {
        userId,
        provider: 'mp',
        externalReference: `${tag}-${ext}`,
        amount: 90,
        amountInMinor: 9000,
        currency: 'brl',
      },
    });

  it('webhook paralelo com o mesmo paymentId gera uma só conversão', async () => {
    const { referred } = await setup();
    const p = await pay(referred.id, 'a');
    const input = {
      userId: referred.id,
      paymentId: p.id,
      planId: 'plan',
      planPriceInCents: 10000,
      paidCents: 9000,
    };
    await Promise.all(Array.from({ length: 8 }, () => referrals.recordConversion(input)));
    const rows = await prisma.referralConversion.findMany({ where: { paymentId: p.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0].discountCents).toBe(1000);
  });

  it('segundo pagamento do mesmo indicado não duplica conversão', async () => {
    const { referred } = await setup();
    const [p1, p2] = [await pay(referred.id, 'b1'), await pay(referred.id, 'b2')];
    const base = { userId: referred.id, planId: 'plan', planPriceInCents: 10000, paidCents: 9000 };
    await referrals.recordConversion({ ...base, paymentId: p1.id });
    await referrals.recordConversion({ ...base, paymentId: p2.id });
    expect(await prisma.referralConversion.count({ where: { referredUserId: referred.id } })).toBe(
      1,
    );
  });

  it('constraints: signup/código únicos e getOrCreateCode paralelo devolve um código', async () => {
    const { referrer, referred, code } = await setup();
    await expect(
      prisma.referralSignup.create({
        data: { referredUserId: referred.id, referralCodeId: code.id },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
    await expect(
      prisma.referralCode.create({ data: { userId: referrer.id, code: 'ZZZZZZZZ' } }),
    ).rejects.toMatchObject({ code: 'P2002' });
    const other = await mk(`o${Math.random()}`);
    await expect(
      prisma.referralCode.create({ data: { userId: other.id, code: code.code } }),
    ).rejects.toMatchObject({ code: 'P2002' });
    const fresh = await mk(`f${Math.random()}`);
    const codes = await Promise.all(
      Array.from({ length: 6 }, () => referrals.getOrCreateCode(fresh.id)),
    );
    expect(new Set(codes.map((c) => c.code)).size).toBe(1);
    expect(await prisma.referralCode.count({ where: { userId: fresh.id } })).toBe(1);
  });

  it('AffiliateLink (userId, couponId): vários NULL ok; share paralelo gera um só link', async () => {
    const admin = await mk(`adm${Math.random()}`);
    const user = await mk(`usr${Math.random()}`);
    const base = {
      marketplace: 'AMAZON' as const,
      input: 'x',
      generatedUrl: 'https://a.test/x',
      userId: user.id,
    };
    await prisma.affiliateLink.create({ data: base });
    await prisma.affiliateLink.create({ data: base });
    await prisma.affiliateLink.create({ data: base });
    const coupon = await prisma.coupon.create({
      data: {
        marketplace: 'AMAZON',
        code: 'C1',
        title: 't',
        kind: 'PERCENT',
        value: 10,
        targetUrl: 'https://www.amazon.com.br/x',
        startsAt: new Date(Date.now() - 1000),
        expiresAt: new Date(Date.now() + 3600_000),
        createdByAdminId: admin.id,
      },
    });
    const fakeLinks = {
      create: async (userId: string, _dto: unknown, couponId: string) =>
        prisma.affiliateLink.create({ data: { ...base, userId, couponId } }),
      shortUrlFor: (id: string) => `s/${id}`,
    };
    const svc = new CouponsService(prisma as never, {} as never, fakeLinks as never);
    const res = await Promise.all(Array.from({ length: 8 }, () => svc.share(user.id, coupon.id)));
    expect(new Set(res.map((r) => r.id)).size).toBe(1);
    expect(
      await prisma.affiliateLink.count({ where: { userId: user.id, couponId: coupon.id } }),
    ).toBe(1);

    // cupom apagado: link permanece com couponId NULL (SetNull)
    await prisma.coupon.delete({ where: { id: coupon.id } });
    expect(await prisma.affiliateLink.count({ where: { userId: user.id, couponId: null } })).toBe(
      4,
    );
  });

  it('exclusão de usuário em cascata (código, signup, conversão); Payment sobrevive; admin com cupom é restrito', async () => {
    const { referrer, referred, code } = await setup();
    const p = await pay(referred.id, 'c');
    await referrals.recordConversion({
      userId: referred.id,
      paymentId: p.id,
      planId: 'plan',
      planPriceInCents: 10000,
      paidCents: 9000,
    });
    await prisma.user.delete({ where: { id: referred.id } });
    expect(await prisma.referralSignup.count({ where: { referralCodeId: code.id } })).toBe(0);
    expect(await prisma.referralConversion.count({ where: { referralCodeId: code.id } })).toBe(0);
    expect(await prisma.payment.findUnique({ where: { id: p.id } })).toMatchObject({
      userId: null,
    });
    await prisma.user.delete({ where: { id: referrer.id } });
    expect(await prisma.referralCode.count({ where: { id: code.id } })).toBe(0);

    const admin = await mk(`adm${Math.random()}`);
    await prisma.coupon.create({
      data: {
        marketplace: 'AMAZON',
        code: 'C2',
        title: 't',
        kind: 'FREE_SHIPPING',
        targetUrl: 'https://www.amazon.com.br/x',
        startsAt: new Date(),
        expiresAt: new Date(Date.now() + 1000),
        createdByAdminId: admin.id,
      },
    });
    await expect(prisma.user.delete({ where: { id: admin.id } })).rejects.toBeDefined();
  });
  it('desconto só para indicado e só na primeira compra (percentual do env)', async () => {
    const svc = new ReferralsService(prisma as never, { get: () => 10 } as never);
    const plan = { priceInCents: 10000 };
    const { referred } = await setup();
    const stranger = await mk(`s${Math.random()}`);
    expect((await svc.referralDiscountFor(referred.id, plan)).finalCents).toBe(9000);
    expect((await svc.referralDiscountFor(stranger.id, plan)).finalCents).toBe(10000);
    const p = await pay(referred.id, 'd');
    await svc.recordConversion({
      userId: referred.id,
      paymentId: p.id,
      planId: 'plan',
      planPriceInCents: 10000,
      paidCents: 9000,
    });
    expect((await svc.referralDiscountFor(referred.id, plan)).finalCents).toBe(10000);
  });

  it('campanha com {{ couponCode }} e cupom expirado pula a oferta: nenhum SalesPost', async () => {
    const user = await mk(`cmp${Math.random()}`);
    const cat = await prisma.category.create({ data: { name: `cat${Math.random()}` } as never });
    const product = await prisma.product.create({
      data: {
        name: 'P',
        description: 'd',
        categoryId: cat.id,
        status: 'APPROVED',
        price: 50,
      } as never,
    });
    const coupon = await prisma.coupon.create({
      data: {
        marketplace: 'AMAZON',
        code: 'OLD',
        title: 't',
        kind: 'FREE_SHIPPING',
        targetUrl: 'https://www.amazon.com.br/x',
        startsAt: new Date(Date.now() - 2000),
        expiresAt: new Date(Date.now() - 1000),
        createdByAdminId: user.id,
      },
    });
    await prisma.affiliateLink.create({
      data: {
        marketplace: 'AMAZON',
        input: 'x',
        generatedUrl: 'https://a.test/x',
        userId: user.id,
        productId: product.id,
        couponId: coupon.id,
      },
    });
    const template = await prisma.contentTemplate.create({
      data: { userId: user.id, name: 't', body: 'Oferta {{ productName }} cupom {{ couponCode }}' },
    });
    const connection = await prisma.socialConnection.create({
      data: { userId: user.id, platform: 'TELEGRAM', label: 'l', credential: 'x' } as never,
    });
    const campaign = await prisma.campaign.create({
      data: {
        userId: user.id,
        name: 'c',
        templateId: template.id,
        connectionId: connection.id,
        intervalMinutes: 60,
        status: 'ACTIVE',
        products: { create: [{ productId: product.id }] },
      } as never,
    });
    const svc = new CampaignsService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
      { shortUrlFor: (id: string) => `s/${id}` } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    jest.spyOn(svc as never, 'assertRunnable' as never).mockResolvedValue(undefined as never);
    await expect(svc.runOnce(user.id, campaign.id)).rejects.toThrow();
    expect(await prisma.salesPost.count({ where: { userId: user.id } })).toBe(0);
  });

  describe('aviso REFERRAL_DISCOUNT_REUSED (banco real)', () => {
    const base = { planId: 'plan', planPriceInCents: 10000 };
    const audits = (paymentId: string) =>
      prisma.auditLog.findMany({
        where: { action: 'REFERRAL_DISCOUNT_REUSED', entityId: paymentId },
      });
    const convs = (userId: string) =>
      prisma.referralConversion.count({ where: { referredUserId: userId } });

    it('primeira compra com desconto: conversão e nenhum aviso; webhook repetido não avisa nem duplica', async () => {
      const { referred } = await setup();
      const p = await pay(referred.id, 'w1');
      const input = { ...base, userId: referred.id, paymentId: p.id, paidCents: 9000 };
      await referrals.recordConversion(input);
      await referrals.recordConversion(input);
      expect(await convs(referred.id)).toBe(1);
      expect(await audits(p.id)).toHaveLength(0);
    });

    it('segunda compra paga com valor menor: aviso sem PII, sem nova conversão', async () => {
      const { referred } = await setup();
      const [p1, p2] = [await pay(referred.id, 'w2a'), await pay(referred.id, 'w2b')];
      await referrals.recordConversion({
        ...base,
        userId: referred.id,
        paymentId: p1.id,
        paidCents: 9000,
      });
      await referrals.recordConversion({
        ...base,
        userId: referred.id,
        paymentId: p2.id,
        paidCents: 9000,
      });
      expect(await convs(referred.id)).toBe(1);
      const rows = await audits(p2.id);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        entity: 'Payment',
        userId: referred.id,
        ip: null,
        userAgent: null,
      });
    });

    it('sem indicação: preço cheio não avisa; abaixo do preço avisa; nunca cria conversão', async () => {
      const u = await mk(`ni${Math.random()}`);
      const [full, less] = [await pay(u.id, 'w3a'), await pay(u.id, 'w3b')];
      await referrals.recordConversion({
        ...base,
        userId: u.id,
        paymentId: full.id,
        paidCents: 10000,
      });
      await referrals.recordConversion({
        ...base,
        userId: u.id,
        paymentId: less.id,
        paidCents: 9000,
      });
      expect(await audits(full.id)).toHaveLength(0);
      expect(await audits(less.id)).toHaveLength(1);
      expect(await convs(u.id)).toBe(0);
    });

    it('corrida: dois pagamentos diferentes pagos abaixo do preço = 1 conversão e 1 aviso; repetição do mesmo não avisa', async () => {
      const { referred } = await setup();
      const [p1, p2] = [await pay(referred.id, 'r1'), await pay(referred.id, 'r2')];
      const a = { ...base, userId: referred.id, paymentId: p1.id, paidCents: 9000 };
      const b = { ...a, paymentId: p2.id };
      await Promise.all([referrals.recordConversion(a), referrals.recordConversion(b)]);
      const conv = await prisma.referralConversion.findUniqueOrThrow({
        where: { referredUserId: referred.id },
      });
      const loserId = conv.paymentId === p1.id ? p2.id : p1.id;
      expect(await audits(conv.paymentId)).toHaveLength(0);
      expect(await audits(loserId)).toHaveLength(1);
      // webhook repetido do vencedor: sem aviso nem duplicata
      await referrals.recordConversion(conv.paymentId === p1.id ? a : b);
      expect(await audits(conv.paymentId)).toHaveLength(0);
      expect(await convs(referred.id)).toBe(1);
    });

    it('log de aviso só carrega userId e paymentId (sem e-mail/nome)', async () => {
      const u = await mk(`pii${Math.random()}`);
      const p = await pay(u.id, 'w4');
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      await referrals.recordConversion({ ...base, userId: u.id, paymentId: p.id, paidCents: 9000 });
      const msg = String(warn.mock.calls[0]?.[0]);
      warn.mockRestore();
      expect(msg).toContain(u.id);
      expect(msg).toContain(p.id);
      expect(msg).not.toContain(u.email);
      expect(msg).not.toContain(u.name);
    });
  });
});
