import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  NotImplementedException,
  ValidationPipe,
} from '@nestjs/common';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { AmazonProvider } from '../marketplace/providers/amazon.provider';
import { CreateAffiliateLinkDto } from '../affiliate-links/dto/create-affiliate-link.dto';
import { AdminCouponsController } from './coupons.controller';
import { CouponsService } from './coupons.service';
import { activeCouponWhere } from './coupon-validity';
import { ListCouponsQueryDto } from './dto/coupon.dto';

const NOW = new Date('2026-06-01T12:00:00Z');
const base = {
  marketplace: 'AMAZON' as const,
  code: 'OFF10',
  title: 't',
  kind: 'PERCENT' as const,
  value: 10,
  targetUrl: 'https://www.amazon.com.br/cupons',
  startsAt: new Date('2026-05-01T00:00:00Z'),
  expiresAt: new Date('2026-07-01T00:00:00Z'),
};

function setup() {
  const prisma = {
    coupon: {
      create: jest.fn().mockResolvedValue({ id: 'c1' }),
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn(),
      update: jest.fn().mockResolvedValue({ id: 'c1' }),
      delete: jest.fn().mockResolvedValue({}),
    },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    affiliateLink: { findFirst: jest.fn().mockResolvedValue(null), deleteMany: jest.fn() },
  };
  const amazon = new AmazonProvider();
  const registry = {
    resolve: jest.fn((m: string) => {
      if (m === 'AMAZON') return amazon;
      if (m === 'TIKTOK_SHOP') throw new NotImplementedException('sem provider');
      return {};
    }),
  };
  const affiliateLinks = {
    create: jest.fn().mockResolvedValue({ id: 'l1', shortUrl: 'x' }),
  };
  const svc = new CouponsService(prisma as never, registry as never, affiliateLinks as never);
  return { svc, prisma, affiliateLinks };
}

describe('CouponsService', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(NOW);
  });
  afterEach(() => jest.useRealTimers());

  it.each([
    ['validade invertida', { expiresAt: base.startsAt }],
    ['PERCENT 150', { value: 150 }],
    ['FREE_SHIPPING com value', { kind: 'FREE_SHIPPING' as const }],
    ['FIXED sem value', { kind: 'FIXED' as const, value: undefined }],
    ['http', { targetUrl: 'http://www.amazon.com.br/x' }],
    ['host de outro dominio', { targetUrl: 'https://evil.com/amazon.com.br' }],
    ['marketplace sem acceptsTargetUrl', { marketplace: 'SHOPEE' as const }],
    ['marketplace sem provider (era 501)', { marketplace: 'TIKTOK_SHOP' as const }],
  ])('create recusa %s com 400', async (_n, patch) => {
    const { svc, prisma } = setup();
    await expect(svc.create('admin', { ...base, ...patch })).rejects.toThrow(BadRequestException);
    expect(prisma.coupon.create).not.toHaveBeenCalled();
  });

  it('create aceita cupom valido', async () => {
    const { svc, prisma } = setup();
    await svc.create('admin', base);
    expect(prisma.coupon.create).toHaveBeenCalledWith({
      data: { ...base, createdByAdminId: 'admin' },
    });
  });

  it('listActive aplica o filtro de validade e o limit', async () => {
    const { svc, prisma } = setup();
    await svc.listActive({ marketplace: 'AMAZON', limit: 5 });
    const args = prisma.coupon.findMany.mock.calls[0][0];
    expect(args.where).toEqual({
      status: 'ACTIVE',
      startsAt: { lte: NOW },
      expiresAt: { gt: NOW },
      removedAt: null,
      // Importado só aparece com o provedor ligado e liberado para clientes.
      OR: [{ providerId: null }, { provider: { enabled: true, publishToClients: true } }],
      marketplace: 'AMAZON',
    });
    expect(args.take).toBe(5);
    expect(args.select.createdByAdminId).toBeUndefined();
  });

  it('a lista do admin traz os manuais primeiro e também os importados ainda presentes', async () => {
    const { svc, prisma } = setup();
    await svc.findAllAdmin();
    const args = prisma.coupon.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ removedAt: null });
    expect(args.orderBy[0]).toEqual({ providerId: { sort: 'asc', nulls: 'first' } });
  });

  it('OTHER não é aceito em cupom manual', async () => {
    const { svc, prisma } = setup();
    await expect(svc.create('admin', { ...base, kind: 'OTHER', value: undefined })).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.coupon.create).not.toHaveBeenCalled();
  });

  it('share: cupom expirado/pausado/inexistente = 404 e nenhum link criado', async () => {
    const { svc, prisma, affiliateLinks } = setup();
    prisma.coupon.findFirst.mockResolvedValue(null);
    await expect(svc.share('u1', 'c1')).rejects.toThrow(NotFoundException);
    expect(prisma.coupon.findFirst.mock.calls[0][0].where).toMatchObject(activeCouponWhere(NOW));
    expect(affiliateLinks.create).not.toHaveBeenCalled();
  });

  it('share: usa o userId do chamador e passa couponId como parametro interno', async () => {
    const { svc, prisma, affiliateLinks } = setup();
    prisma.coupon.findFirst.mockResolvedValue({ ...base, id: 'c1' });
    await svc.share('userA', 'c1');
    expect(affiliateLinks.create).toHaveBeenCalledWith(
      'userA',
      { marketplace: 'AMAZON', productUrl: base.targetUrl },
      expect.objectContaining({ id: 'c1' }),
    );
  });
});

describe('CouponsService.share idempotente', () => {
  it('devolve o link existente do proprio usuario (where userId + couponId) sem criar', async () => {
    const { svc, prisma, affiliateLinks } = setup();
    prisma.coupon.findFirst.mockResolvedValue({ ...base, id: 'c1' });
    prisma.affiliateLink.findFirst.mockResolvedValue({ id: 'lA', generatedUrl: 'short/lA' });
    const r = await svc.share('userA', 'c1');
    expect(r).toMatchObject({ id: 'lA', shortUrl: 'short/lA' });
    expect(prisma.affiliateLink.findFirst.mock.calls[0][0].where).toEqual({
      userId: 'userA',
      couponId: 'c1',
    });
    expect(affiliateLinks.create).not.toHaveBeenCalled();
  });

  it('usuario B nao recebe o link de A (busca sempre com o userId de B)', async () => {
    const { svc, prisma, affiliateLinks } = setup();
    prisma.coupon.findFirst.mockResolvedValue({ ...base, id: 'c1' });
    affiliateLinks.create.mockResolvedValue({ id: 'lB', shortUrl: 'short/lB' });
    prisma.affiliateLink.findFirst.mockImplementation(({ where }) =>
      Promise.resolve(where.userId === 'userA' ? { id: 'lA' } : null),
    );
    prisma.affiliateLink.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'lB' });
    const r = await svc.share('userB', 'c1');
    expect(r.id).toBe('lB');
    expect(
      prisma.affiliateLink.findFirst.mock.calls.every(([a]) => a.where.userId === 'userB'),
    ).toBe(true);
  });

  it('corrida (P2002 no unique): re-busca e devolve o existente, sem apagar nada', async () => {
    const { svc, prisma, affiliateLinks } = setup();
    prisma.coupon.findFirst.mockResolvedValue({ ...base, id: 'c1' });
    prisma.affiliateLink.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'l1', generatedUrl: 'short/l1' });
    affiliateLinks.create.mockRejectedValue(Object.assign(new Error('dup'), { code: 'P2002' }));
    const r = await svc.share('userA', 'c1');
    expect(r).toMatchObject({ id: 'l1', shortUrl: 'short/l1' });
    expect(prisma.affiliateLink.deleteMany).not.toHaveBeenCalled();
  });

  it('erro que nao e P2002 e repassado', async () => {
    const { svc, prisma, affiliateLinks } = setup();
    prisma.coupon.findFirst.mockResolvedValue({ ...base, id: 'c1' });
    affiliateLinks.create.mockRejectedValue(new Error('boom'));
    await expect(svc.share('userA', 'c1')).rejects.toThrow('boom');
  });
});

describe('DTOs e guards', () => {
  const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
  const query = (q: object) => pipe.transform(q, { type: 'query', metatype: ListCouponsQueryDto });

  it.each(['0', '51', '1.5', 'abc'])('GET /coupons?limit=%s = 400', async (limit) => {
    await expect(query({ limit })).rejects.toThrow(BadRequestException);
  });

  it('limit 1 e 50 passam; padrao 20; campo extra = 400', async () => {
    await expect(query({ limit: '1' })).resolves.toMatchObject({ limit: 1 });
    await expect(query({ limit: '50' })).resolves.toMatchObject({ limit: 50 });
    await expect(query({})).resolves.toMatchObject({ limit: 20 });
    await expect(query({ foo: 1 })).rejects.toThrow(BadRequestException);
  });

  it('couponId no corpo de POST /affiliate-links = 400', async () => {
    await expect(
      pipe.transform(
        { marketplace: 'AMAZON', productUrl: 'https://amazon.com.br/x', couponId: 'c1' },
        { type: 'body', metatype: CreateAffiliateLinkDto },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rotas admin exigem ADMIN e RolesGuard', () => {
    expect(Reflect.getMetadata(ROLES_KEY, AdminCouponsController)).toEqual(['ADMIN']);
    expect(Reflect.getMetadata('__guards__', AdminCouponsController)).toHaveLength(1);
  });
});

describe('CouponsService admin: update, remove e auditoria', () => {
  const current = { ...base, id: 'c1' };

  it('create grava AuditLog sem o codigo do cupom', async () => {
    const { svc, prisma } = setup();
    await svc.create('admin', base);
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: { action: 'COUPON_CREATED', entity: 'Coupon', entityId: 'c1', userId: 'admin' },
    });
  });

  it('update mescla com o cupom atual, revalida e audita', async () => {
    const { svc, prisma } = setup();
    prisma.coupon.findUnique.mockResolvedValue(current);
    await svc.update('admin', 'c1', { value: 20 });
    expect(prisma.coupon.update).toHaveBeenCalledWith({ where: { id: 'c1' }, data: { value: 20 } });
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: { action: 'COUPON_UPDATED', entity: 'Coupon', entityId: 'c1', userId: 'admin' },
    });
  });

  it.each([
    ['valor incoerente com o kind', { value: 150 }],
    ['expiresAt <= startsAt (contra o startsAt atual)', { expiresAt: base.startsAt }],
    ['targetUrl invalido', { targetUrl: 'nao-e-url' }],
    ['targetUrl de outro host', { targetUrl: 'https://evil.com/x' }],
  ])('update recusa %s e nao grava nem audita', async (_n, patch) => {
    const { svc, prisma } = setup();
    prisma.coupon.findUnique.mockResolvedValue(current);
    await expect(svc.update('admin', 'c1', patch)).rejects.toThrow(BadRequestException);
    expect(prisma.coupon.update).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('update trocando para FREE_SHIPPING zera o value', async () => {
    const { svc, prisma } = setup();
    prisma.coupon.findUnique.mockResolvedValue(current);
    await svc.update('admin', 'c1', { kind: 'FREE_SHIPPING' });
    expect(prisma.coupon.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: { kind: 'FREE_SHIPPING', value: null },
    });
  });

  it('update de cupom inexistente = 404', async () => {
    const { svc, prisma } = setup();
    prisma.coupon.findUnique.mockResolvedValue(null);
    await expect(svc.update('admin', 'x', { title: 't' })).rejects.toThrow(NotFoundException);
    expect(prisma.coupon.update).not.toHaveBeenCalled();
  });

  it('remove apaga o cupom, audita e nao mexe nos links (FK SetNull)', async () => {
    const { svc, prisma } = setup();
    prisma.coupon.findUnique.mockResolvedValue({ providerId: null });
    await svc.remove('admin', 'c1');
    expect(prisma.coupon.delete).toHaveBeenCalledWith({ where: { id: 'c1' } });
    expect(prisma.affiliateLink.deleteMany).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: { action: 'COUPON_DELETED', entity: 'Coupon', entityId: 'c1', userId: 'admin' },
    });
    const schema = readFileSync(join(__dirname, '../../../prisma/schema.prisma'), 'utf8');
    expect(schema).toMatch(/coupon\s+Coupon\?\s+@relation\([^)]*onDelete: SetNull\)/);
  });

  it('remove de cupom inexistente = 404 e nao audita', async () => {
    const { svc, prisma } = setup();
    prisma.coupon.findUnique.mockResolvedValue(null);
    await expect(svc.remove('admin', 'x')).rejects.toThrow(NotFoundException);
    expect(prisma.coupon.delete).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });
});

describe('CouponsService admin: oferta importada', () => {
  const imported = { ...base, id: 'c1', kind: 'OTHER', value: null, providerId: 'p1' };

  it('pausa só com o status, sem revalidar os fatos do provedor', async () => {
    const { svc, prisma } = setup();
    prisma.coupon.findUnique.mockResolvedValue(imported);
    await svc.update('admin', 'c1', { status: 'PAUSED', title: undefined });
    expect(prisma.coupon.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: { status: 'PAUSED' },
    });
  });

  it.each([
    ['outro campo', { status: 'PAUSED' as const, title: 'x' }],
    ['sem status', {}],
  ])('recusa %s', async (_n, patch) => {
    const { svc, prisma } = setup();
    prisma.coupon.findUnique.mockResolvedValue(imported);
    await expect(svc.update('admin', 'c1', patch)).rejects.toThrow(BadRequestException);
    expect(prisma.coupon.update).not.toHaveBeenCalled();
  });

  it('não exclui: a sincronização recriaria', async () => {
    const { svc, prisma } = setup();
    prisma.coupon.findUnique.mockResolvedValue(imported);
    await expect(svc.remove('admin', 'c1')).rejects.toThrow(BadRequestException);
    expect(prisma.coupon.delete).not.toHaveBeenCalled();
  });
});

describe('CouponsService.share: erros do AffiliateLinksService', () => {
  it.each([
    ['sem tag do marketplace', new BadRequestException('Configure seu ID de afiliado')],
    ['acima do limite do plano', new ForbiddenException('limite')],
  ])('%s: repassa o erro e nao cria link', async (_n, err) => {
    const { svc, prisma, affiliateLinks } = setup();
    prisma.coupon.findFirst.mockResolvedValue({ ...base, id: 'c1' });
    affiliateLinks.create.mockRejectedValue(err);
    await expect(svc.share('userA', 'c1')).rejects.toBe(err);
    expect(prisma.affiliateLink.deleteMany).not.toHaveBeenCalled();
  });
});
