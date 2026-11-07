import { BadRequestException, NotFoundException, ValidationPipe } from '@nestjs/common';
import { AffiliateLinksService } from '../affiliate-links/affiliate-links.service';
import { ChannelSignatureService } from '../content/channel-signature.service';
import { ContentTemplatesService } from '../content/content-templates.service';
import { ProductData } from '../marketplace/interfaces/marketplace-provider.interface';
import { MarketplaceProviderRegistry } from '../marketplace/marketplace-provider.registry';
import { AmazonProvider } from '../marketplace/providers/amazon.provider';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { ComposerService } from './composer.service';
import { ComposeSalesPostDto } from './dto/compose-sales-post.dto';

const U1 = 'user-1';
const TEMPLATE_ID = '11111111-1111-4111-8111-111111111111';
const CONN_A = '22222222-2222-4222-8222-222222222222';
const CONN_B = '33333333-3333-4333-8333-333333333333';
const LIST_ID = '44444444-4444-4444-8444-444444444444';
const URL_OK = 'https://www.amazon.com.br/dp/B000TEST';
const BODY = '{nome}\nPor {preco}\nCompre: {link}';

function build(product: ProductData = { title: 'Fone X', price: 99.9, currency: 'BRL' }) {
  const amazon = new AmazonProvider();
  const validateProductUrl = jest.spyOn(amazon, 'validateProductUrl').mockResolvedValue(product);
  const registry = new MarketplaceProviderRegistry([amazon]);
  registry.onModuleInit();

  const prisma = {
    socialConnection: { findMany: jest.fn() },
    channelList: { findFirst: jest.fn() },
    affiliateLink: { findFirst: jest.fn().mockResolvedValue(null) },
    salesPost: {
      create: jest.fn(({ data }) =>
        Promise.resolve({
          id: 'post-1',
          status: data.status,
          message: data.message,
          imageUrl: data.imageUrl ?? null,
        }),
      ),
    },
  };
  const planAccess = {
    assertUserActive: jest.fn().mockResolvedValue(undefined),
    assertCanGenerateAffiliateLink: jest.fn().mockResolvedValue(undefined),
  };
  const affiliateLinks = {
    create: jest.fn().mockResolvedValue({ id: 'link-1', marketplace: 'AMAZON' }),
    shortUrlFor: jest.fn((id: string, t?: string) =>
      t ? `https://api.test/r/${id}?t=${t}` : `https://api.test/r/${id}`,
    ),
  };
  const templates = {
    getOwnedForUse: jest.fn().mockResolvedValue({ id: TEMPLATE_ID, body: BODY }),
  };
  const signatures = { resolveForTarget: jest.fn().mockResolvedValue('') };

  const service = new ComposerService(
    prisma as unknown as PrismaService,
    planAccess as unknown as PlanAccessService,
    registry,
    affiliateLinks as unknown as AffiliateLinksService,
    templates as unknown as ContentTemplatesService,
    signatures as unknown as ChannelSignatureService,
  );
  const connections = (...ids: string[]) =>
    prisma.socialConnection.findMany.mockResolvedValue(
      ids.map((id) => ({ id, platform: 'TELEGRAM', label: `canal ${id.slice(0, 2)}` })),
    );
  return {
    service,
    prisma,
    planAccess,
    affiliateLinks,
    templates,
    signatures,
    validateProductUrl,
    connections,
  };
}

const dto = (over: Partial<ComposeSalesPostDto> = {}): ComposeSalesPostDto => ({
  productUrl: URL_OK,
  templateId: TEMPLATE_ID,
  targetIds: [CONN_A],
  ...over,
});

describe('ComposerService.compose (#207)', () => {
  it('URL de loja suportada gera link, rascunho e alvos em uma chamada', async () => {
    const ctx = build();
    ctx.connections(CONN_A, CONN_B);

    const result = await ctx.service.compose(U1, dto({ targetIds: [CONN_A, CONN_B] }));

    expect(ctx.affiliateLinks.create).toHaveBeenCalledWith(U1, {
      marketplace: 'AMAZON',
      productUrl: URL_OK,
    });
    const data = ctx.prisma.salesPost.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ userId: U1, affiliateLinkId: 'link-1', status: 'DRAFT' });
    expect(data.targets.create).toEqual([
      { connectionId: CONN_A, status: 'DRAFT' },
      { connectionId: CONN_B, status: 'DRAFT' },
    ]);
    expect(result.salesPost.status).toBe('DRAFT');
    expect(result.previews.map((p) => p.connectionId)).toEqual([CONN_A, CONN_B]);
    expect(result.salesPost.message).toContain('Fone X');
    expect(result.salesPost.message).toContain('https://api.test/r/link-1');
    expect(result.product.source).toBe('official-api');
  });

  it('com um único destino, o link rastreado leva ?t= igual ao id do alvo criado', async () => {
    const ctx = build();
    ctx.connections(CONN_A);

    await ctx.service.compose(U1, dto());

    const target = ctx.prisma.salesPost.create.mock.calls[0][0].data.targets.create[0];
    expect(target.id).toEqual(expect.any(String));
    expect(ctx.affiliateLinks.shortUrlFor).toHaveBeenCalledWith('link-1', target.id);
  });

  it('domínio parecido (amazon.com.br.evil.com), http e URL com senha são recusados antes de qualquer chamada externa', async () => {
    for (const bad of [
      'https://amazon.com.br.evil.com/dp/B000TEST',
      'https://evil.com/amazon.com.br/dp/B000TEST',
      'http://www.amazon.com.br/dp/B000TEST',
      'https://user:pass@www.amazon.com.br/dp/B000TEST',
      'ftp://www.amazon.com.br/dp/B000TEST',
      'não é url',
    ]) {
      const ctx = build();
      ctx.connections(CONN_A);
      await expect(ctx.service.compose(U1, dto({ productUrl: bad }))).rejects.toThrow(
        BadRequestException,
      );
      expect(ctx.validateProductUrl).not.toHaveBeenCalled();
      expect(ctx.affiliateLinks.create).not.toHaveBeenCalled();
      expect(ctx.prisma.salesPost.create).not.toHaveBeenCalled();
    }
  });

  it('targetIds de outro usuário (ou inativos) -> 404, sem consumir provider nem criar link ou post', async () => {
    const ctx = build();
    ctx.connections(CONN_A); // CONN_B não volta: não é do usuário

    await expect(ctx.service.compose(U1, dto({ targetIds: [CONN_A, CONN_B] }))).rejects.toThrow(
      NotFoundException,
    );

    expect(ctx.prisma.socialConnection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: [CONN_A, CONN_B] }, userId: U1, isActive: true },
      }),
    );
    expect(ctx.validateProductUrl).not.toHaveBeenCalled();
    expect(ctx.affiliateLinks.create).not.toHaveBeenCalled();
    expect(ctx.prisma.salesPost.create).not.toHaveBeenCalled();
  });

  it('lista de canais: usa os itens da lista do próprio usuário; lista alheia -> 404', async () => {
    const ctx = build();
    ctx.prisma.channelList.findFirst.mockResolvedValue({
      items: [{ socialConnectionId: CONN_A }, { socialConnectionId: CONN_B }],
    });
    ctx.connections(CONN_A, CONN_B);

    const result = await ctx.service.compose(
      U1,
      dto({ targetIds: undefined, channelListId: LIST_ID }),
    );
    expect(result.previews).toHaveLength(2);
    expect(ctx.prisma.channelList.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: LIST_ID, userId: U1 } }),
    );

    ctx.prisma.channelList.findFirst.mockResolvedValue(null);
    await expect(
      ctx.service.compose(U1, dto({ targetIds: undefined, channelListId: LIST_ID })),
    ).rejects.toThrow(NotFoundException);
  });

  it('exige exatamente um entre channelListId e targetIds (400)', async () => {
    const ctx = build();
    await expect(
      ctx.service.compose(U1, dto({ channelListId: LIST_ID, targetIds: [CONN_A] })),
    ).rejects.toThrow(BadRequestException);
    await expect(ctx.service.compose(U1, dto({ targetIds: undefined }))).rejects.toThrow(
      BadRequestException,
    );
  });

  it('preço enviado no corpo é ignorado: o texto usa só o preço oficial', async () => {
    const ctx = build({ title: 'Fone X', price: 99.9, currency: 'BRL' });
    ctx.connections(CONN_A);
    const withPrice = { ...dto(), price: 1 } as ComposeSalesPostDto;

    const result = await ctx.service.compose(U1, withPrice);

    expect(result.product.price).toBe(99.9);
    expect(result.salesPost.message).toMatch(/99,90/);
    expect(result.salesPost.message).not.toMatch(/R\$\s?1,00/);
  });

  it('o ValidationPipe global recusa `price` no corpo (400) em vez de usá-lo', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    await expect(
      pipe.transform(
        { productUrl: URL_OK, templateId: TEMPLATE_ID, targetIds: [CONN_A], price: 1 },
        { type: 'body', metatype: ComposeSalesPostDto },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('sem preço oficial, o texto sai sem preço (a linha some) e sem desconto inventado', async () => {
    const ctx = build({ title: 'Fone X' });
    ctx.connections(CONN_A);

    const result = await ctx.service.compose(U1, dto());

    expect(result.product.price).toBeNull();
    expect(result.salesPost.message).not.toMatch(/Por /);
    expect(result.salesPost.message).toContain('Fone X');
    expect(result.salesPost.message).not.toMatch(/desconto|% off/i);
  });

  it('preço em outra moeda não é formatado como reais: sai sem preço, com aviso', async () => {
    const ctx = build({ title: 'Gadget', price: 20, currency: 'USD' });
    ctx.connections(CONN_A);

    const result = await ctx.service.compose(U1, dto());

    expect(result.product.price).toBeNull();
    expect(result.salesPost.message).not.toMatch(/20/);
    expect(result.warnings.join(' ')).toMatch(/não está em reais/);
  });

  it('reaproveita o link do próprio usuário para a mesma URL (não cria outro)', async () => {
    const ctx = build();
    ctx.connections(CONN_A);
    ctx.prisma.affiliateLink.findFirst.mockResolvedValue({ id: 'link-existente' });

    const result = await ctx.service.compose(U1, dto());

    expect(ctx.prisma.affiliateLink.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: U1, marketplace: 'AMAZON', input: URL_OK } }),
    );
    expect(ctx.affiliateLinks.create).not.toHaveBeenCalled();
    expect(result.affiliateLink.id).toBe('link-existente');
  });

  it('o teto de links do plano limita o compose antes de chamar o provider', async () => {
    const ctx = build();
    ctx.connections(CONN_A);
    ctx.planAccess.assertCanGenerateAffiliateLink.mockRejectedValue(new Error('limite'));

    await expect(ctx.service.compose(U1, dto())).rejects.toThrow('limite');
    expect(ctx.validateProductUrl).not.toHaveBeenCalled();
  });

  it('a prévia por canal acrescenta a assinatura do canal e avisa se passar do limite; a mensagem base fica sem assinatura', async () => {
    const ctx = build();
    ctx.connections(CONN_A);
    ctx.signatures.resolveForTarget.mockResolvedValue('— Equipe SIL');

    const result = await ctx.service.compose(U1, dto());

    expect(result.previews[0].text.endsWith('\n\n— Equipe SIL')).toBe(true);
    expect(result.salesPost.message).not.toContain('Equipe SIL');
    expect(ctx.signatures.resolveForTarget).toHaveBeenCalledWith(U1, {
      connectionId: CONN_A,
      platform: 'TELEGRAM',
    });
  });

  it('imagem só entra se for https', async () => {
    const ctx = build({ title: 'Fone X', imageUrl: 'http://cdn.test/a.jpg' });
    ctx.connections(CONN_A);
    const insecure = await ctx.service.compose(U1, dto());
    expect(insecure.salesPost.imageUrl).toBeNull();

    const ctx2 = build({ title: 'Fone X', imageUrl: 'https://cdn.test/a.jpg' });
    ctx2.connections(CONN_A);
    const secure = await ctx2.service.compose(U1, dto());
    expect(secure.salesPost.imageUrl).toBe('https://cdn.test/a.jpg');
  });
});
