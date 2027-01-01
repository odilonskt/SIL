import { NotImplementedException } from '@nestjs/common';
import { CouponAggregatorService } from './coupon-aggregator.service';
import { CouponProviderError, ProviderCoupon } from './providers/coupon-provider.adapter';

const coupon = (externalId: string): ProviderCoupon => ({
  externalId,
  advertiserId: '9',
  storeName: 'Loja',
  title: 't',
  description: null,
  terms: null,
  code: null,
  url: 'https://www.loja.com.br/x',
  startsAt: new Date('2026-05-01T00:00:00Z'),
  expiresAt: new Date('2026-07-01T00:00:00Z'),
});

const page = (ids: string[], hasMore = false) => ({
  coupons: ids.map(coupon),
  received: ids.length,
  hasMore,
});

function setup(provider: unknown = { id: 'p1', enabled: true, credential: 'cifrado' }) {
  const prisma = {
    couponProvider: {
      findUnique: jest.fn().mockResolvedValue(provider),
      update: jest.fn().mockResolvedValue({}),
    },
    couponSyncLog: {
      create: jest.fn().mockResolvedValue({ id: 'log1' }),
      update: jest.fn().mockResolvedValue({}),
    },
    coupon: {
      findMany: jest.fn().mockResolvedValue([]),
      upsert: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 3 }),
    },
  };
  const awin = {
    key: 'AWIN' as const,
    getRateLimitInfo: () => ({ callsPerMinute: 20 }),
    fetchCoupons: jest.fn().mockResolvedValue(page(['1'])),
  };
  const registry = {
    resolve: jest.fn((m: string) => {
      if (m === 'TIKTOK_SHOP') throw new NotImplementedException();
      return { acceptsTargetUrl: (u: URL) => m === 'KABUM' && u.hostname === 'www.kabum.com.br' };
    }),
  };
  const svc = new CouponAggregatorService(
    prisma as never,
    { decrypt: () => 'credencial' } as never,
    registry as never,
    awin as never,
  );
  const sleep = jest.fn().mockResolvedValue(undefined);
  Object.assign(svc, { sleep });
  return { svc, prisma, awin, sleep };
}

describe('CouponAggregatorService.sync', () => {
  it('grava por provedor + ID externo e não mexe no status de quem já existe', async () => {
    const { svc, prisma } = setup();
    prisma.coupon.findMany.mockResolvedValue([{ externalId: '1' }]);
    await expect(svc.sync('AWIN')).resolves.toMatchObject({ updated: 1, imported: 0, removed: 3 });
    const args = prisma.coupon.upsert.mock.calls[0][0];
    expect(args.where).toEqual({ providerId_externalId: { providerId: 'p1', externalId: '1' } });
    expect(args.create).toMatchObject({ kind: 'OTHER', marketplace: 'AWIN_OUTRAS' });
    expect(args.update).toMatchObject({ removedAt: null });
    expect(args.update).not.toHaveProperty('status');
    expect(prisma.couponProvider.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'CONNECTED' }) }),
    );
  });

  it('usa a loja do SIL que aceita o endereço', async () => {
    const { svc, prisma, awin } = setup();
    awin.fetchCoupons.mockResolvedValue({
      coupons: [{ ...coupon('1'), url: 'https://www.kabum.com.br/x' }],
      received: 1,
      hasMore: false,
    });
    await svc.sync('AWIN');
    expect(prisma.coupon.upsert.mock.calls[0][0].create.marketplace).toBe('KABUM');
  });

  it('pagina respeitando o limite e não duplica item repetido', async () => {
    const { svc, prisma, awin, sleep } = setup();
    awin.fetchCoupons
      .mockResolvedValueOnce(page(['1', '2'], true))
      .mockResolvedValueOnce(page(['2', '3']));
    await expect(svc.sync('AWIN')).resolves.toMatchObject({
      fetched: 4,
      imported: 3,
      skipped: 1,
    });
    expect(sleep).toHaveBeenCalledWith(3000);
    expect(prisma.coupon.upsert).toHaveBeenCalledTimes(3);
  });

  it('página repetida encerra sem remover nada', async () => {
    const { svc, prisma, awin } = setup();
    awin.fetchCoupons.mockResolvedValue(page(['1'], true));
    await svc.sync('AWIN');
    expect(awin.fetchCoupons).toHaveBeenCalledTimes(2);
    expect(prisma.coupon.updateMany).not.toHaveBeenCalled();
  });

  it('falha registra o erro, não remove nada e repassa', async () => {
    const { svc, prisma, awin } = setup();
    awin.fetchCoupons.mockRejectedValue(new CouponProviderError('A Awin respondeu 500'));
    await expect(svc.sync('AWIN')).rejects.toThrow('respondeu 500');
    expect(prisma.coupon.updateMany).not.toHaveBeenCalled();
    expect(prisma.couponSyncLog.update.mock.calls[0][0].data).toMatchObject({
      status: 'FAILED',
      error: 'A Awin respondeu 500',
    });
    expect(prisma.couponProvider.update.mock.calls[0][0].data.status).toBe('ERROR');
  });

  it('nenhum item reconhecido é mudança de formato: falha e não remove o catálogo', async () => {
    const { svc, prisma, awin } = setup();
    awin.fetchCoupons.mockResolvedValue({ coupons: [], received: 2, hasMore: false });
    await expect(svc.sync('AWIN')).rejects.toThrow('Nenhuma oferta reconhecida');
    expect(prisma.coupon.updateMany).not.toHaveBeenCalled();
  });

  it('erro interno não vai para o histórico', async () => {
    const { svc, prisma } = setup();
    prisma.coupon.upsert.mockRejectedValue(new Error('detalhe do banco'));
    await expect(svc.sync('AWIN')).rejects.toThrow();
    expect(prisma.couponSyncLog.update.mock.calls[0][0].data.error).toBe(
      'Falha ao sincronizar o provedor',
    );
  });

  it.each([
    ['sem cadastro', null],
    ['desligado', { id: 'p1', enabled: false, credential: 'c' }],
    ['sem credencial', { id: 'p1', enabled: true, credential: null }],
  ])('não sincroniza provedor %s', async (_, provider) => {
    const { svc, awin } = setup(provider);
    await expect(svc.sync('AWIN')).rejects.toThrow('não configurado');
    expect(awin.fetchCoupons).not.toHaveBeenCalled();
  });

  it('provedor sem API de cupons é recusado', async () => {
    await expect(setup().svc.sync('AMAZON')).rejects.toThrow('sem API de cupons');
  });
});
