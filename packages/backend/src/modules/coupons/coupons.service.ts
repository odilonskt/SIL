import {
  BadRequestException,
  Injectable,
  NotFoundException,
  NotImplementedException,
} from '@nestjs/common';
import { AffiliateLinksService } from '../affiliate-links/affiliate-links.service';
import { MarketplaceProviderRegistry } from '../marketplace/marketplace-provider.registry';
import { PrismaService } from '../shared/prisma/prisma.service';
import { activeCouponWhere } from './coupon-validity';
import { CreateCouponDto, ListCouponsQueryDto, UpdateCouponDto } from './dto/coupon.dto';

const LINK_SELECT = {
  id: true,
  marketplace: true,
  input: true,
  generatedUrl: true,
  productId: true,
  createdAt: true,
} as const;

interface CouponFields {
  marketplace: CreateCouponDto['marketplace'];
  kind: CreateCouponDto['kind'];
  value?: number | null;
  targetUrl: string;
  startsAt: Date;
  expiresAt: Date;
}

@Injectable()
export class CouponsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: MarketplaceProviderRegistry,
    private readonly affiliateLinks: AffiliateLinksService,
  ) {}

  private validate(c: CouponFields): void {
    if (!(c.expiresAt > c.startsAt)) {
      throw new BadRequestException('expiresAt deve ser posterior a startsAt');
    }
    const v = c.value;
    if (c.kind === 'PERCENT' && !(v != null && v >= 1 && v <= 100)) {
      throw new BadRequestException('PERCENT exige value entre 1 e 100');
    }
    if (c.kind === 'FIXED' && !(v != null && v > 0)) {
      throw new BadRequestException('FIXED exige value maior que 0');
    }
    if (c.kind === 'OTHER') {
      throw new BadRequestException('OTHER é só para ofertas importadas');
    }
    if (c.kind === 'FREE_SHIPPING' && v != null) {
      throw new BadRequestException('FREE_SHIPPING não aceita value');
    }

    let url: URL;
    try {
      url = new URL(c.targetUrl);
    } catch {
      throw new BadRequestException('targetUrl inválida');
    }
    if (url.protocol !== 'https:') throw new BadRequestException('targetUrl deve ser https');
    // resolve() lança 501 sem provider: para cupom isso é entrada inválida (400).
    let provider: ReturnType<MarketplaceProviderRegistry['resolve']> | undefined;
    try {
      provider = this.registry.resolve(c.marketplace);
    } catch (error) {
      if (!(error instanceof NotImplementedException)) throw error;
    }
    if (!provider?.acceptsTargetUrl) {
      throw new BadRequestException(`Marketplace ${c.marketplace} não suporta cupons`);
    }
    if (!provider.acceptsTargetUrl(url)) {
      throw new BadRequestException('targetUrl não pertence ao marketplace informado');
    }
  }

  async create(adminId: string, dto: CreateCouponDto) {
    this.validate(dto);
    const coupon = await this.prisma.coupon.create({
      data: { ...dto, createdByAdminId: adminId },
    });
    await this.audit('COUPON_CREATED', coupon.id, adminId);
    return coupon;
  }

  async update(adminId: string, id: string, dto: UpdateCouponDto) {
    const current = await this.prisma.coupon.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Cupom não encontrado');
    if (current.providerId) return this.updateImported(adminId, id, dto);
    const merged = { ...current, ...dto };
    // Trocar o kind sem enviar value descarta o value antigo (ele não valeria para o novo kind).
    if (dto.kind && dto.kind !== current.kind && dto.value === undefined) merged.value = null;
    this.validate(merged);
    const updated = await this.prisma.coupon.update({
      where: { id },
      data: { ...dto, ...(merged.value === null && { value: null }) },
    });
    await this.audit('COUPON_UPDATED', id, adminId);
    return updated;
  }

  // Os fatos da oferta são do provedor (a sincronização os sobrescreve): o admin só pausa ou reativa.
  private async updateImported(adminId: string, id: string, { status, ...rest }: UpdateCouponDto) {
    if (!status || Object.values(rest).some((value) => value !== undefined)) {
      throw new BadRequestException('Oferta importada: só o status pode ser alterado');
    }
    const updated = await this.prisma.coupon.update({ where: { id }, data: { status } });
    await this.audit('COUPON_UPDATED', id, adminId);
    return updated;
  }

  async remove(adminId: string, id: string) {
    const current = await this.prisma.coupon.findUnique({
      where: { id },
      select: { providerId: true },
    });
    if (!current) throw new NotFoundException('Cupom não encontrado');
    // A próxima sincronização recriaria a oferta como ativa.
    if (current.providerId) {
      throw new BadRequestException('Oferta importada não é excluída: pause');
    }
    // Links já criados ficam: AffiliateLink.couponId é onDelete SetNull.
    await this.prisma.coupon.delete({ where: { id } });
    await this.audit('COUPON_DELETED', id, adminId);
  }

  // Sem o código do cupom nem outros dados: só ação, entidade e id.
  private async audit(action: string, entityId: string, userId: string) {
    await this.prisma.auditLog.create({ data: { action, entity: 'Coupon', entityId, userId } });
  }

  async findAllAdmin() {
    // Os curados à mão vêm primeiro, para o catálogo importado não os empurrar para fora da lista.
    // shortcut: 200 linhas sem busca; paginar quando os importados passarem disso.
    return await this.prisma.coupon.findMany({
      where: { removedAt: null },
      orderBy: [{ providerId: { sort: 'asc', nulls: 'first' } }, { createdAt: 'desc' }],
      take: 200,
    });
  }

  async listActive({ marketplace, limit = 20 }: ListCouponsQueryDto) {
    return await this.prisma.coupon.findMany({
      where: { ...activeCouponWhere(new Date()), ...(marketplace && { marketplace }) },
      select: {
        id: true,
        marketplace: true,
        code: true,
        title: true,
        description: true,
        storeName: true,
        lastValidatedAt: true,
        kind: true,
        value: true,
        minOrderValue: true,
        terms: true,
        startsAt: true,
        expiresAt: true,
      },
      orderBy: { expiresAt: 'asc' },
      take: limit,
    });
  }

  async share(userId: string, couponId: string) {
    const coupon = await this.prisma.coupon.findFirst({
      where: { id: couponId, ...activeCouponWhere(new Date()) },
    });
    if (!coupon) throw new NotFoundException('Cupom não encontrado');

    // Idempotente por (userId, couponId): devolve o link existente do próprio usuário.
    const find = () =>
      this.prisma.affiliateLink.findFirst({
        where: { userId, couponId: coupon.id },
        select: LINK_SELECT,
      });
    const existing = await find();
    if (existing) return this.withShortUrl(existing);

    try {
      return await this.affiliateLinks.create(
        userId,
        { marketplace: coupon.marketplace, productUrl: coupon.targetUrl },
        coupon,
      );
    } catch (error) {
      // Corrida: unique (userId, couponId). create() pode já ter gasto a chamada ao provider oficial.
      if ((error as { code?: string })?.code !== 'P2002') throw error;
      const raced = await find();
      if (!raced) throw error;
      return this.withShortUrl(raced);
    }
  }

  private withShortUrl<T extends { generatedUrl: string }>(link: T) {
    return { ...link, shortUrl: link.generatedUrl };
  }
}
