import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  NotImplementedException,
  UnprocessableEntityException,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AffiliateLinksService } from '../affiliate-links/affiliate-links.service';
import { ChannelSignatureService } from '../content/channel-signature.service';
import { ContentTemplatesService } from '../content/content-templates.service';
import { SalesPostDispatchQueueService } from '../automation/queue/sales-post-dispatch-queue.service';
import { ProductData } from '../marketplace/interfaces/marketplace-provider.interface';
import { MarketplaceProviderRegistry } from '../marketplace/marketplace-provider.registry';
import { MarketplaceTagsService } from '../marketplace/marketplace-tags.service';
import { AmazonProvider } from '../marketplace/providers/amazon.provider';
import { MercadoLivreProvider } from '../marketplace/providers/mercado-livre.provider';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { ComposerController } from './composer.controller';
import { ComposerService } from './composer.service';
import { ComposeSalesPostDto } from './dto/compose-sales-post.dto';
import { PublishGuardService } from './publish-guard.service';

const U1 = 'user-1';
const TEMPLATE_ID = '11111111-1111-4111-8111-111111111111';
const CONN_A = '22222222-2222-4222-8222-222222222222';
const CONN_B = '33333333-3333-4333-8333-333333333333';
const LIST_ID = '44444444-4444-4444-8444-444444444444';
const URL_OK = 'https://www.amazon.com.br/dp/B000TEST';
const BODY = '{nome}\nPor {preco}\nCompre: {link}';

interface FakePost {
  id: string;
  userId: string;
  status: string;
  message: string;
  imageUrl: string | null;
  scheduledAt: Date | null;
  idempotencyKey?: string;
  idempotencyHash?: string;
  targets: { id: string; connectionId: string; status: string; message: string }[];
}

function build(
  product: ProductData = { title: 'Fone X', price: 99.9, currency: 'BRL' },
  opts: { templateBody?: string; realProvider?: MercadoLivreProvider | AmazonProvider } = {},
) {
  const { realProvider } = opts;
  const amazon = realProvider ?? new AmazonProvider();
  const validateProductUrl = realProvider
    ? jest.spyOn(realProvider, 'validateProductUrl')
    : jest.spyOn(amazon, 'validateProductUrl').mockResolvedValue(product);
  const registry = new MarketplaceProviderRegistry([amazon]);
  registry.onModuleInit();

  // Estado em memória: o que foi criado fica visível para a idempotência e para a contagem de cota.
  const posts: FakePost[] = [];
  // Mutex = a trava por usuário (pg_advisory_xact_lock): transações do compose rodam uma de cada vez.
  let lock: Promise<unknown> = Promise.resolve();
  const slotRows = { dedupe: [] as unknown[], cadence: [] as unknown[] };

  const prisma = {
    socialConnection: { findMany: jest.fn() },
    channelList: { findFirst: jest.fn() },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    affiliateLink: { findFirst: jest.fn().mockResolvedValue(null) },
    salesPostTarget: {
      findMany: jest.fn((args: { where: { salesPost: { affiliateLinkId?: string } } }) =>
        Promise.resolve(args.where.salesPost.affiliateLinkId ? slotRows.dedupe : slotRows.cadence),
      ),
    },
    salesPost: {
      create: jest.fn(({ data }: { data: Record<string, any> }) => {
        const post: FakePost = {
          id: `post-${posts.length + 1}`,
          userId: data.userId,
          status: data.status,
          message: data.message,
          imageUrl: data.imageUrl ?? null,
          scheduledAt: data.scheduledAt ?? null,
          idempotencyKey: data.idempotencyKey,
          idempotencyHash: data.idempotencyHash,
          targets: data.targets.create,
        };
        posts.push(post);
        return Promise.resolve({
          id: post.id,
          status: post.status,
          message: post.message,
          imageUrl: post.imageUrl,
          scheduledAt: post.scheduledAt,
        });
      }),
      findFirst: jest.fn(({ where }: { where: { userId: string; idempotencyKey: string } }) => {
        const post = posts.find(
          (p) => p.userId === where.userId && p.idempotencyKey === where.idempotencyKey,
        );
        return Promise.resolve(
          post
            ? {
                id: post.id,
                status: post.status,
                message: post.message,
                imageUrl: post.imageUrl,
                scheduledAt: post.scheduledAt,
                idempotencyHash: post.idempotencyHash,
                targets: post.targets,
              }
            : null,
        );
      }),
      deleteMany: jest.fn(({ where }: { where: { id: string } }) => {
        const index = posts.findIndex((p) => p.id === where.id);
        if (index >= 0) posts.splice(index, 1);
        return Promise.resolve({ count: 1 });
      }),
    },
    $executeRaw: jest.fn().mockResolvedValue(1),
    $transaction: jest.fn(<T>(callback: (tx: unknown) => Promise<T>) => {
      const run = lock.then(() => callback(prisma));
      lock = run.catch(() => undefined);
      return run;
    }),
  };
  const planAccess = {
    assertUserActive: jest.fn().mockResolvedValue(undefined),
    assertCanGenerateAffiliateLink: jest.fn().mockResolvedValue(undefined),
    assertCanPublish: jest.fn().mockResolvedValue(undefined),
  };
  const affiliateLinks = {
    create: jest.fn().mockResolvedValue({ id: 'link-1', marketplace: 'AMAZON' }),
    shortUrlFor: jest.fn((id: string, t?: string) =>
      t ? `https://api.test/r/${id}?t=${t}` : `https://api.test/r/${id}`,
    ),
  };
  const templates = {
    getOwnedForUse: jest
      .fn()
      .mockResolvedValue({ id: TEMPLATE_ID, body: opts.templateBody ?? BODY }),
  };
  const signatures = { resolveForTarget: jest.fn().mockResolvedValue('') };
  const dispatchQueue = { enqueue: jest.fn().mockResolvedValue(undefined) };
  const guard = new PublishGuardService({
    get: (_key: string, def: number) => def,
  } as unknown as ConfigService);
  const marketplaceTags = { hasTag: jest.fn().mockResolvedValue(true) };

  const service = new ComposerService(
    prisma as unknown as PrismaService,
    planAccess as unknown as PlanAccessService,
    registry,
    affiliateLinks as unknown as AffiliateLinksService,
    templates as unknown as ContentTemplatesService,
    signatures as unknown as ChannelSignatureService,
    guard,
    dispatchQueue as unknown as SalesPostDispatchQueueService,
    marketplaceTags as unknown as MarketplaceTagsService,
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
    marketplaceTags,
    validateProductUrl,
    connections,
    dispatchQueue,
    posts,
    slotRows,
  };
}

type Ctx = ReturnType<typeof build>;

/** Compose em rascunho/publicação nova: nunca é replay, então o resultado completo existe. */
type ComposeOutcome = Awaited<ReturnType<ComposerService['compose']>>;
type NewCompose = Extract<ComposeOutcome, { replayed: false }>;

async function composed(ctx: Ctx, input: ComposeSalesPostDto, key?: string): Promise<NewCompose> {
  const result = await ctx.service.compose(U1, input, key);
  if (result.replayed) {
    throw new Error('esperava um resultado novo, veio replay');
  }
  return result as NewCompose;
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

    const result = await composed(ctx, dto({ targetIds: [CONN_A, CONN_B] }));

    expect(ctx.affiliateLinks.create).toHaveBeenCalledWith(U1, {
      marketplace: 'AMAZON',
      productUrl: URL_OK,
    });
    const data = ctx.prisma.salesPost.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ userId: U1, affiliateLinkId: 'link-1', status: 'DRAFT' });
    expect(data.targets.create).toEqual([
      expect.objectContaining({
        connectionId: CONN_A,
        status: 'DRAFT',
        message: expect.any(String),
      }),
      expect.objectContaining({
        connectionId: CONN_B,
        status: 'DRAFT',
        message: expect.any(String),
      }),
    ]);
    expect(result.salesPost.status).toBe('DRAFT');
    expect(result.previews.map((p) => p.connectionId)).toEqual([CONN_A, CONN_B]);
    expect(result.salesPost.message).toContain('Fone X');
    expect(result.salesPost.message).toContain('https://api.test/r/link-1');
    expect(result.product.source).toBe('official-api');
  });

  it('cada destino leva no texto o ?t= igual ao id do próprio alvo criado (também com vários destinos)', async () => {
    const ctx = build();
    ctx.connections(CONN_A, CONN_B);

    await composed(ctx, dto({ targetIds: [CONN_A, CONN_B] }));

    const targets = ctx.prisma.salesPost.create.mock.calls[0][0].data.targets.create;
    expect(targets).toHaveLength(2);
    expect(targets[0].id).not.toBe(targets[1].id);
    for (const target of targets) {
      expect(target.message).toContain(`https://api.test/r/link-1?t=${target.id}`);
    }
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

    const result = await composed(ctx, dto({ targetIds: undefined, channelListId: LIST_ID }));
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

  it('null vale como ausente: null/null, lista vazia e null+null -> 400 sem provider, link ou post', async () => {
    const cases: Partial<ComposeSalesPostDto>[] = [
      { targetIds: null as unknown as undefined, channelListId: null as unknown as undefined },
      { targetIds: null as unknown as undefined },
      { targetIds: [] },
      { targetIds: [], channelListId: null as unknown as undefined },
    ];
    for (const over of cases) {
      const ctx = build();
      await expect(ctx.service.compose(U1, dto(over))).rejects.toThrow(BadRequestException);
      expect(ctx.validateProductUrl).not.toHaveBeenCalled();
      expect(ctx.affiliateLinks.create).not.toHaveBeenCalled();
      expect(ctx.prisma.salesPost.create).not.toHaveBeenCalled();
    }
  });

  it('targetIds null + channelListId válido usa a lista; channelListId null + targetIds válido usa as conexões', async () => {
    const ctx = build();
    ctx.prisma.channelList.findFirst.mockResolvedValue({
      items: [{ socialConnectionId: CONN_A }],
    });
    ctx.connections(CONN_A);
    const viaList = await ctx.service.compose(
      U1,
      dto({ targetIds: null as unknown as undefined, channelListId: LIST_ID }),
    );
    expect(viaList.previews).toHaveLength(1);

    const viaIds = await ctx.service.compose(
      U1,
      dto({ channelListId: null as unknown as undefined, targetIds: [CONN_A] }),
    );
    expect(viaIds.previews).toHaveLength(1);
  });

  it('o ValidationPipe recusa null em targetIds e channelListId (400)', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    for (const extra of [{ targetIds: null }, { channelListId: null }, { targetIds: [] }]) {
      await expect(
        pipe.transform(
          { productUrl: URL_OK, templateId: TEMPLATE_ID, ...extra },
          { type: 'body', metatype: ComposeSalesPostDto },
        ),
      ).rejects.toThrow(BadRequestException);
    }
  });

  it('preço enviado no corpo é ignorado: o texto usa só o preço oficial', async () => {
    const ctx = build({ title: 'Fone X', price: 99.9, currency: 'BRL' });
    ctx.connections(CONN_A);
    const withPrice = { ...dto(), price: 1 } as ComposeSalesPostDto;

    const result = await composed(ctx, withPrice);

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

    const result = await composed(ctx, dto());

    expect(result.product.price).toBeNull();
    expect(result.salesPost.message).not.toMatch(/Por /);
    expect(result.salesPost.message).toContain('Fone X');
    expect(result.salesPost.message).not.toMatch(/desconto|% off/i);
  });

  it('preço em outra moeda não é formatado como reais: sai sem preço, com aviso', async () => {
    const ctx = build({ title: 'Gadget', price: 20, currency: 'USD' });
    ctx.connections(CONN_A);

    const result = await composed(ctx, dto());

    expect(result.product.price).toBeNull();
    expect(result.salesPost.message).not.toMatch(/20/);
    expect(result.warnings.join(' ')).toMatch(/não está em reais/);
  });

  it('reaproveita o link do próprio usuário para a mesma URL (não cria outro)', async () => {
    const ctx = build();
    ctx.connections(CONN_A);
    ctx.prisma.affiliateLink.findFirst.mockResolvedValue({ id: 'link-existente' });

    const result = await composed(ctx, dto());

    expect(ctx.prisma.affiliateLink.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: U1, marketplace: 'AMAZON', input: URL_OK, couponId: null },
      }),
    );
    expect(ctx.affiliateLinks.create).not.toHaveBeenCalled();
    expect(result.affiliateLink.id).toBe('link-existente');
  });

  it('sem tag de afiliado do marketplace -> 400 e o provider NÃO é chamado (nem link nem post)', async () => {
    const ctx = build();
    ctx.connections(CONN_A);
    ctx.marketplaceTags.hasTag.mockResolvedValue(false);

    await expect(ctx.service.compose(U1, dto())).rejects.toThrow(/Configure seu ID de afiliado/);
    expect(ctx.marketplaceTags.hasTag).toHaveBeenCalledWith(U1, 'AMAZON');
    expect(ctx.validateProductUrl).not.toHaveBeenCalled();
    expect(ctx.affiliateLinks.create).not.toHaveBeenCalled();
    expect(ctx.prisma.salesPost.create).not.toHaveBeenCalled();
  });

  it('o teto de links do plano limita um link NOVO antes de chamar o provider', async () => {
    const ctx = build();
    ctx.connections(CONN_A);
    ctx.planAccess.assertCanGenerateAffiliateLink.mockRejectedValue(new Error('limite'));

    await expect(ctx.service.compose(U1, dto())).rejects.toThrow('limite');
    expect(ctx.validateProductUrl).not.toHaveBeenCalled();
  });

  it('link reaproveitado não consome o teto de links (só o throttler e o cache limitam o provider)', async () => {
    const ctx = build();
    ctx.connections(CONN_A);
    ctx.prisma.affiliateLink.findFirst.mockResolvedValue({ id: 'link-existente' });
    ctx.planAccess.assertCanGenerateAffiliateLink.mockRejectedValue(new Error('limite'));

    await expect(ctx.service.compose(U1, dto())).resolves.toBeDefined();
    expect(ctx.planAccess.assertCanGenerateAffiliateLink).not.toHaveBeenCalled();
  });

  it('mesma URL duas vezes -> o provider é chamado uma vez só (cache curto)', async () => {
    const ctx = build();
    ctx.connections(CONN_A);

    await ctx.service.compose(U1, dto());
    await ctx.service.compose(U1, dto({ productUrl: `${URL_OK}#frag` }));

    expect(ctx.validateProductUrl).toHaveBeenCalledTimes(1);
  });

  it('falha do provider não fica em cache', async () => {
    const ctx = build();
    ctx.connections(CONN_A);
    ctx.validateProductUrl.mockRejectedValueOnce(new BadRequestException('fora do ar'));

    await expect(ctx.service.compose(U1, dto())).rejects.toThrow('fora do ar');
    await expect(ctx.service.compose(U1, dto())).resolves.toBeDefined();
    expect(ctx.validateProductUrl).toHaveBeenCalledTimes(2);
  });

  it('só reaproveita link sem cupom e registra AuditLog COMPOSE_DRAFT_CREATED', async () => {
    const ctx = build();
    ctx.connections(CONN_A);

    await ctx.service.compose(U1, dto());

    expect(ctx.prisma.affiliateLink.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ couponId: null }) }),
    );
    expect(ctx.prisma.auditLog.create).toHaveBeenCalledWith({
      data: {
        action: 'COMPOSE_DRAFT_CREATED',
        entity: 'SalesPost',
        entityId: 'post-1',
        userId: U1,
      },
    });
  });

  it.each([
    ['sem currency', { title: 'X', price: 10 }],
    ['preço NaN', { title: 'X', price: Number.NaN, currency: 'BRL' }],
    ['preço Infinity', { title: 'X', price: Infinity, currency: 'BRL' }],
  ])('%s: o texto sai sem preço', async (_name, product) => {
    const ctx = build(product as ProductData);
    ctx.connections(CONN_A);

    const result = await ctx.service.compose(U1, dto());

    expect(result.product.price).toBeNull();
    expect(result.salesPost.message).not.toMatch(/NaN|Infinity|Por /);
  });

  describe('com o provider REAL do Mercado Livre', () => {
    const ML_URL = 'https://produto.mercadolivre.com.br/MLB-1234567890-fone-_JM';
    const jsonResponse = (body: unknown) =>
      ({ ok: true, json: () => Promise.resolve(body) }) as unknown as Response;

    afterEach(() => jest.restoreAllMocks());

    it('lê preço pela API oficial (fetch mockado), cria o link e o rascunho', async () => {
      const fetchSpy = jest.spyOn(global, 'fetch').mockImplementation((input) => {
        const target = String(input);
        return Promise.resolve(
          target.endsWith('/description')
            ? jsonResponse({ plain_text: 'Bom fone' })
            : jsonResponse({
                title: 'Fone ML',
                price: 149.9,
                original_price: null,
                currency_id: 'BRL',
                thumbnail: 'https://http2.mlstatic.com/a.jpg',
                status: 'active',
              }),
        );
      });
      const ctx = build(undefined, { realProvider: new MercadoLivreProvider() });
      ctx.affiliateLinks.create.mockResolvedValue({ id: 'link-ml' });
      ctx.connections(CONN_A);

      const result = await ctx.service.compose(U1, dto({ productUrl: ML_URL }));

      expect(fetchSpy.mock.calls.map((c) => String(c[0]))).toContain(
        'https://api.mercadolibre.com/items/MLB1234567890',
      );
      expect(ctx.affiliateLinks.create).toHaveBeenCalledWith(U1, {
        marketplace: 'MERCADO_LIVRE',
        productUrl: ML_URL,
      });
      expect(result.product).toMatchObject({ title: 'Fone ML', price: 149.9 });
      expect(result.salesPost.message).toMatch(/149,90/);
    });

    it('provider que não consulta produto (501) -> repassa o 501, sem link nem post', async () => {
      const ctx = build(undefined, { realProvider: new AmazonProvider() });
      ctx.connections(CONN_A);

      await expect(ctx.service.compose(U1, dto())).rejects.toBeInstanceOf(NotImplementedException);
      expect(ctx.affiliateLinks.create).not.toHaveBeenCalled();
      expect(ctx.prisma.salesPost.create).not.toHaveBeenCalled();
      expect(ctx.prisma.auditLog.create).not.toHaveBeenCalled();
    });
  });

  it('a prévia por canal acrescenta a assinatura do canal e avisa se passar do limite; a mensagem base fica sem assinatura', async () => {
    const ctx = build();
    ctx.connections(CONN_A);
    ctx.signatures.resolveForTarget.mockResolvedValue('— Equipe SIL');

    const result = await composed(ctx, dto());

    const stored = ctx.prisma.salesPost.create.mock.calls[0][0].data.targets.create[0].message;
    expect(result.previews[0].text).toBe(stored); // a prévia é o texto que será enviado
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
    const insecure = await composed(ctx, dto());
    expect(insecure.salesPost.imageUrl).toBeNull();

    const ctx2 = build({ title: 'Fone X', imageUrl: 'https://cdn.test/a.jpg' });
    ctx2.connections(CONN_A);
    const secure = await composed(ctx2, dto());
    expect(secure.salesPost.imageUrl).toBe('https://cdn.test/a.jpg');
  });
});

describe('ComposerService.compose publicar e agendar (#208)', () => {
  const KEY = 'chave-idem-0001';
  const KEY_2 = 'chave-idem-0002';
  const publish = (over: Partial<ComposeSalesPostDto> = {}) => dto({ mode: 'publish', ...over });
  const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000);
  const rejection = async (promise: Promise<unknown>) => {
    try {
      await promise;
    } catch (error) {
      return error as { getStatus(): number; getResponse(): Record<string, unknown> };
    }
    throw new Error('esperava uma rejeição');
  };
  const nothingCreated = (ctx: Ctx) => {
    expect(ctx.prisma.salesPost.create).not.toHaveBeenCalled();
    expect(ctx.dispatchQueue.enqueue).not.toHaveBeenCalled();
  };

  afterEach(() => jest.useRealTimers());

  describe('modos', () => {
    it('publish: cria SalesPost e alvos já SCHEDULED, sob a trava do usuário, e enfileira sem atraso', async () => {
      const ctx = build();
      ctx.connections(CONN_A, CONN_B);

      const result = await composed(ctx, publish({ targetIds: [CONN_A, CONN_B] }), KEY);

      const { data } = ctx.prisma.salesPost.create.mock.calls[0][0];
      expect(data).toMatchObject({
        userId: U1,
        status: 'SCHEDULED',
        scheduledAt: undefined,
        idempotencyKey: KEY,
      });
      expect(data.targets.create.map((t: { status: string }) => t.status)).toEqual([
        'SCHEDULED',
        'SCHEDULED',
      ]);
      expect(ctx.prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(ctx.prisma.$executeRaw).toHaveBeenCalledTimes(1); // pg_advisory_xact_lock
      expect(ctx.dispatchQueue.enqueue).toHaveBeenCalledWith('post-1', undefined);
      expect(result.replayed).toBe(false);
      expect(result.salesPost.status).toBe('SCHEDULED');
      expect(ctx.planAccess.assertCanPublish).toHaveBeenLastCalledWith(U1, ctx.prisma);
    });

    it('schedule: grava scheduledAt e enfileira com o mesmo horário (delay no BullMQ)', async () => {
      const ctx = build();
      ctx.connections(CONN_A);
      const when = inMinutes(120);

      const result = await composed(
        ctx,
        dto({ mode: 'schedule', scheduledAt: when.toISOString() }),
        KEY,
      );

      expect(ctx.prisma.salesPost.create.mock.calls[0][0].data).toMatchObject({
        status: 'SCHEDULED',
        scheduledAt: when,
      });
      expect(ctx.dispatchQueue.enqueue).toHaveBeenCalledWith('post-1', when);
      expect(result.salesPost.scheduledAt).toEqual(when);
    });

    it('schedule fora da janela (passado, < 1 min, > 30 dias, ausente) e scheduledAt fora de schedule -> 400, nada criado', async () => {
      const bad: Partial<ComposeSalesPostDto>[] = [
        { mode: 'schedule', scheduledAt: inMinutes(-5).toISOString() },
        { mode: 'schedule', scheduledAt: new Date(Date.now() + 30_000).toISOString() },
        { mode: 'schedule', scheduledAt: inMinutes(31 * 24 * 60).toISOString() },
        { mode: 'schedule' },
        { mode: 'publish', scheduledAt: inMinutes(120).toISOString() },
        { mode: 'draft', scheduledAt: inMinutes(120).toISOString() },
      ];
      for (const over of bad) {
        const ctx = build();
        ctx.connections(CONN_A);
        await expect(ctx.service.compose(U1, dto(over), KEY)).rejects.toThrow(BadRequestException);
        expect(ctx.validateProductUrl).not.toHaveBeenCalled();
        nothingCreated(ctx);
      }
    });

    it('draft: sem chave, sem trava, sem cota, sem fila; cria DRAFT com o texto por alvo', async () => {
      const ctx = build();
      ctx.connections(CONN_A);

      const result = await composed(ctx, dto());

      expect(result.salesPost.status).toBe('DRAFT');
      expect(ctx.prisma.$transaction).not.toHaveBeenCalled();
      expect(ctx.planAccess.assertCanPublish).not.toHaveBeenCalled();
      expect(ctx.dispatchQueue.enqueue).not.toHaveBeenCalled();
      const post = ctx.prisma.salesPost.create.mock.calls[0][0].data;
      expect(post.idempotencyKey).toBeUndefined();
    });

    it('destino de outro usuário em publish -> 404, sem provider, sem post, sem job', async () => {
      const ctx = build();
      ctx.connections(CONN_A); // CONN_B não é do usuário

      await expect(
        ctx.service.compose(U1, publish({ targetIds: [CONN_A, CONN_B] }), KEY),
      ).rejects.toThrow(NotFoundException);

      expect(ctx.validateProductUrl).not.toHaveBeenCalled();
      expect(ctx.planAccess.assertCanPublish).not.toHaveBeenCalled();
      nothingCreated(ctx);
    });

    it('texto acima do limite do canal: 400 TEXT_TOO_LONG em publish (nada criado); em draft só aviso', async () => {
      const longBody = `${'x'.repeat(5000)} {link}`;
      const ctx = build(undefined, { templateBody: longBody });
      ctx.connections(CONN_A);

      const error = await rejection(ctx.service.compose(U1, publish(), KEY));
      expect(error.getStatus()).toBe(400);
      expect(error.getResponse()).toMatchObject({
        code: 'TEXT_TOO_LONG',
        channels: [expect.objectContaining({ connectionId: CONN_A, charLimit: 4096 })],
      });
      nothingCreated(ctx);

      const draft = await composed(ctx, dto());
      expect(draft.previews[0].warnings).toHaveLength(1);
      expect(draft.salesPost.status).toBe('DRAFT');
    });
  });

  describe('texto por alvo (assinatura e ?t=)', () => {
    it('dois canais com assinaturas diferentes: cada alvo grava o próprio texto, com o próprio ?t=', async () => {
      const ctx = build();
      ctx.connections(CONN_A, CONN_B);
      ctx.signatures.resolveForTarget.mockImplementation(
        (_user: string, target: { connectionId: string }) =>
          Promise.resolve(target.connectionId === CONN_A ? '— Equipe A' : ''),
      );

      const result = await composed(ctx, publish({ targetIds: [CONN_A, CONN_B] }), KEY);

      const [a, b] = ctx.prisma.salesPost.create.mock.calls[0][0].data.targets.create;
      expect(a.message.endsWith('\n\n— Equipe A')).toBe(true);
      expect(b.message).not.toContain('Equipe');
      expect(a.message).toContain(`?t=${a.id}`);
      expect(b.message).toContain(`?t=${b.id}`);
      expect(a.message).not.toContain(`?t=${b.id}`);
      expect(result.salesPost.message).not.toContain('?t=');
      expect(result.previews.map((p) => p.text)).toEqual([a.message, b.message]);
    });
  });

  describe('idempotência', () => {
    it('segunda chamada com a mesma Idempotency-Key devolve o mesmo post e não cria nem consulta provider; só reenfileira o mesmo job (idempotente)', async () => {
      const ctx = build();
      ctx.connections(CONN_A);

      const first = await composed(ctx, publish(), KEY);
      const second = await ctx.service.compose(U1, publish(), KEY);

      expect(second.replayed).toBe(true);
      expect(second.salesPost.id).toBe(first.salesPost.id);
      expect(ctx.prisma.salesPost.create).toHaveBeenCalledTimes(1);
      expect(ctx.dispatchQueue.enqueue.mock.calls.map(([id]) => id)).toEqual(['post-1', 'post-1']);
      expect(ctx.validateProductUrl).toHaveBeenCalledTimes(1);
      expect(ctx.affiliateLinks.create).toHaveBeenCalledTimes(1);
      expect(ctx.posts).toHaveLength(1);
    });

    it('duas chamadas simultâneas com a mesma chave resultam em um único post', async () => {
      const ctx = build();
      ctx.connections(CONN_A);

      const [a, b] = await Promise.all([
        ctx.service.compose(U1, publish(), KEY),
        ctx.service.compose(U1, publish(), KEY),
      ]);

      expect(ctx.posts).toHaveLength(1);
      expect(ctx.dispatchQueue.enqueue.mock.calls.map(([id]) => id)).toEqual(['post-1', 'post-1']);
      expect(a.salesPost.id).toBe(b.salesPost.id);
      expect([a.replayed, b.replayed].sort()).toEqual([false, true]);
    });

    it('replay de post ainda SCHEDULED reenfileira: o 1º pedido morreu antes do enqueue e a limpeza também falhou', async () => {
      const ctx = build();
      ctx.connections(CONN_A);
      const when = inMinutes(30);
      const input = dto({ mode: 'schedule', scheduledAt: when.toISOString() });
      ctx.dispatchQueue.enqueue.mockRejectedValueOnce(new Error('redis fora'));
      ctx.prisma.salesPost.deleteMany.mockRejectedValueOnce(new Error('banco fora'));

      await expect(ctx.service.compose(U1, input, KEY)).rejects.toThrow('banco fora');
      expect(ctx.posts).toHaveLength(1); // órfão: SCHEDULED e sem job

      const retry = await ctx.service.compose(U1, input, KEY);

      expect(retry.replayed).toBe(true);
      expect(ctx.dispatchQueue.enqueue).toHaveBeenLastCalledWith('post-1', when);
      expect(ctx.posts).toHaveLength(1);
    });

    it('replay: se o reenfileiramento falhar responde 503 e NÃO apaga o post; repetir a chave de novo funciona', async () => {
      const ctx = build();
      ctx.connections(CONN_A);
      await composed(ctx, publish(), KEY);
      ctx.dispatchQueue.enqueue.mockRejectedValueOnce(new Error('redis fora'));

      const error = await rejection(ctx.service.compose(U1, publish(), KEY));

      expect(error.getStatus()).toBe(503);
      expect(ctx.prisma.salesPost.deleteMany).not.toHaveBeenCalled();
      expect(ctx.posts).toHaveLength(1);

      const again = await ctx.service.compose(U1, publish(), KEY);
      expect(again.replayed).toBe(true);
    });

    it('replay de post que já saiu do SCHEDULED (ex.: SENT) não reenfileira', async () => {
      const ctx = build();
      ctx.connections(CONN_A);
      await composed(ctx, publish(), KEY);
      ctx.posts[0].status = 'SENT';

      const again = await ctx.service.compose(U1, publish(), KEY);

      expect(again.replayed).toBe(true);
      expect(ctx.dispatchQueue.enqueue).toHaveBeenCalledTimes(1);
    });

    it('replay vale mesmo depois que o scheduledAt ficou perto ou no passado', async () => {
      jest.useFakeTimers({
        now: new Date('2026-11-07T10:00:00.000Z'),
        doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval', 'queueMicrotask'],
      });
      const ctx = build();
      ctx.connections(CONN_A);
      const input = dto({ mode: 'schedule', scheduledAt: '2026-11-07T10:30:00.000Z' });

      await composed(ctx, input, KEY);
      jest.setSystemTime(new Date('2026-11-07T11:00:00.000Z'));
      const again = await ctx.service.compose(U1, input, KEY);

      expect(again.replayed).toBe(true);
      expect(ctx.posts).toHaveLength(1);
    });

    it('mesma chave com corpo diferente -> 422 e nada novo', async () => {
      const ctx = build();
      ctx.connections(CONN_A);
      await composed(ctx, publish(), KEY);

      await expect(ctx.service.compose(U1, publish({ targetIds: [CONN_B] }), KEY)).rejects.toThrow(
        UnprocessableEntityException,
      );
      await expect(
        ctx.service.compose(U1, publish({ productUrl: `${URL_OK}?x=1` }), KEY),
      ).rejects.toThrow(UnprocessableEntityException);

      expect(ctx.posts).toHaveLength(1);
      expect(ctx.dispatchQueue.enqueue).toHaveBeenCalledTimes(1);
    });

    it('a ordem dos destinos e confirmDuplicate não mudam a identidade da requisição', async () => {
      const ctx = build();
      ctx.connections(CONN_A, CONN_B);
      await composed(ctx, publish({ targetIds: [CONN_A, CONN_B] }), KEY);

      const again = await ctx.service.compose(
        U1,
        publish({ targetIds: [CONN_B, CONN_A], confirmDuplicate: true }),
        KEY,
      );

      expect(again.replayed).toBe(true);
    });

    it('a chave é por usuário: a mesma string de outro usuário não enxerga o post do primeiro', async () => {
      const ctx = build();
      ctx.connections(CONN_A);
      await composed(ctx, publish(), KEY);

      const other = await ctx.service.compose('user-2', publish(), KEY);

      expect(other.replayed).toBe(false);
      expect(ctx.posts.map((p) => p.userId)).toEqual([U1, 'user-2']);
      expect(ctx.prisma.salesPost.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 'user-2', idempotencyKey: KEY } }),
      );
    });

    it('publish/schedule sem chave válida -> 400, antes de qualquer chamada externa', async () => {
      for (const key of [undefined, '', 'curta', 'x'.repeat(129), 'chave com espaço 1']) {
        const ctx = build();
        ctx.connections(CONN_A);
        await expect(ctx.service.compose(U1, publish(), key)).rejects.toThrow(BadRequestException);
        expect(ctx.validateProductUrl).not.toHaveBeenCalled();
        nothingCreated(ctx);
      }
    });

    it('falha ao enfileirar: apaga o post (escopado, ainda SCHEDULED), responde 503 e a chave fica livre', async () => {
      const ctx = build();
      ctx.connections(CONN_A);
      ctx.dispatchQueue.enqueue.mockRejectedValueOnce(new Error('redis fora'));

      const error = await rejection(ctx.service.compose(U1, publish(), KEY));

      expect(error.getStatus()).toBe(503);
      expect(ctx.prisma.salesPost.deleteMany).toHaveBeenCalledWith({
        where: { id: 'post-1', userId: U1, status: 'SCHEDULED' },
      });
      expect(ctx.posts).toHaveLength(0);

      const retry = await composed(ctx, publish(), KEY);
      expect(retry.replayed).toBe(false);
      expect(ctx.posts).toHaveLength(1);
    });
  });

  describe('dedupe', () => {
    const recent = (connectionId: string, hoursAgo: number) => ({
      connectionId,
      salesPost: { scheduledAt: null, createdAt: new Date(Date.now() - hoursAgo * 3_600_000) },
    });

    it('mesmo produto no mesmo canal na janela -> 409 DUPLICATE_POST e nada é criado', async () => {
      const ctx = build();
      ctx.connections(CONN_A);
      ctx.prisma.affiliateLink.findFirst.mockResolvedValue({ id: 'link-1' });
      ctx.slotRows.dedupe = [recent(CONN_A, 2)];

      const error = await rejection(ctx.service.compose(U1, publish(), KEY));

      expect(error.getStatus()).toBe(409);
      expect(error.getResponse()).toMatchObject({
        code: 'DUPLICATE_POST',
        duplicates: [expect.objectContaining({ connectionId: CONN_A })],
      });
      expect(ctx.validateProductUrl).not.toHaveBeenCalled(); // preflight: falha antes do provider
      nothingCreated(ctx);
    });

    it('a checagem de dedupe roda de novo dentro da transação (link novo, corrida entre pedidos)', async () => {
      const ctx = build(); // sem link existente: preflight não tem o que comparar
      ctx.connections(CONN_A);
      ctx.slotRows.dedupe = [recent(CONN_A, 1)];

      const error = await rejection(ctx.service.compose(U1, publish(), KEY));

      expect(error.getResponse()).toMatchObject({ code: 'DUPLICATE_POST' });
      nothingCreated(ctx);
    });

    it('confirmDuplicate: true segue em frente (com nova chave) e o post é criado', async () => {
      const ctx = build();
      ctx.connections(CONN_A);
      ctx.prisma.affiliateLink.findFirst.mockResolvedValue({ id: 'link-1' });
      ctx.slotRows.dedupe = [recent(CONN_A, 2)];
      await expect(ctx.service.compose(U1, publish(), KEY)).rejects.toThrow();

      const result = await composed(ctx, publish({ confirmDuplicate: true }), KEY_2);

      expect(result.salesPost.status).toBe('SCHEDULED');
      expect(ctx.posts).toHaveLength(1);
    });

    it('draft não é barrado por dedupe nem por cadência', async () => {
      const ctx = build();
      ctx.connections(CONN_A);
      ctx.prisma.affiliateLink.findFirst.mockResolvedValue({ id: 'link-1' });
      ctx.slotRows.dedupe = [recent(CONN_A, 1)];
      ctx.slotRows.cadence = [recent(CONN_A, 0)];

      const result = await composed(ctx, dto());

      expect(result.salesPost.status).toBe('DRAFT');
      expect(ctx.prisma.salesPostTarget.findMany).not.toHaveBeenCalled();
    });
  });

  describe('cadência', () => {
    it('publicar dentro do intervalo mínimo do canal -> 429 CADENCE_TOO_SOON com nextAvailableAt, nada criado', async () => {
      const ctx = build();
      ctx.connections(CONN_A);
      ctx.slotRows.cadence = [
        { connectionId: CONN_A, salesPost: { scheduledAt: null, createdAt: inMinutes(-5) } },
      ];

      const error = await rejection(ctx.service.compose(U1, publish(), KEY));

      expect(error.getStatus()).toBe(429);
      const body = error.getResponse() as { code: string; nextAvailableAt: string };
      expect(body.code).toBe('CADENCE_TOO_SOON');
      const wait = new Date(body.nextAvailableAt).getTime() - Date.now();
      expect(wait).toBeGreaterThan(9 * 60_000);
      expect(wait).toBeLessThanOrEqual(10 * 60_000);
      nothingCreated(ctx);
    });

    it('agendamento colado em outro agendamento do canal é recusado, e o horário checado é o scheduledAt', async () => {
      const ctx = build();
      ctx.connections(CONN_A);
      const other = inMinutes(120);
      ctx.slotRows.cadence = [
        { connectionId: CONN_A, salesPost: { scheduledAt: other, createdAt: new Date() } },
      ];
      const when = new Date(other.getTime() + 5 * 60_000);

      const error = await rejection(
        ctx.service.compose(U1, dto({ mode: 'schedule', scheduledAt: when.toISOString() }), KEY),
      );

      expect(error.getResponse()).toMatchObject({
        code: 'CADENCE_TOO_SOON',
        nextAvailableAt: new Date(other.getTime() + 15 * 60_000).toISOString(),
      });
      const query =
        ctx.prisma.salesPostTarget.findMany.mock.calls.at(-1)?.[0].where.salesPost.OR[0];
      expect(query.scheduledAt.gt).toEqual(new Date(when.getTime() - 15 * 60_000));
      nothingCreated(ctx);
    });

    it('cadência não é contornada por confirmDuplicate', async () => {
      const ctx = build();
      ctx.connections(CONN_A);
      ctx.slotRows.cadence = [
        { connectionId: CONN_A, salesPost: { scheduledAt: null, createdAt: inMinutes(-1) } },
      ];

      const error = await rejection(
        ctx.service.compose(U1, publish({ confirmDuplicate: true }), KEY),
      );

      expect(error.getStatus()).toBe(429);
      nothingCreated(ctx);
    });
  });

  describe('cota', () => {
    it('cota estourada -> 403 sem criar post, alvo, link novo, consultar provider nem enfileirar', async () => {
      const ctx = build();
      ctx.connections(CONN_A);
      ctx.planAccess.assertCanPublish.mockRejectedValue(new ForbiddenException('Limite de 10'));

      await expect(ctx.service.compose(U1, publish(), KEY)).rejects.toThrow(ForbiddenException);

      expect(ctx.validateProductUrl).not.toHaveBeenCalled();
      expect(ctx.affiliateLinks.create).not.toHaveBeenCalled();
      expect(ctx.posts).toHaveLength(0);
      nothingCreated(ctx);
    });

    it('a cota é rechecada dentro da transação: estouro tardio também não deixa post', async () => {
      const ctx = build();
      ctx.connections(CONN_A);
      ctx.planAccess.assertCanPublish
        .mockResolvedValueOnce(undefined) // preflight passou
        .mockRejectedValueOnce(new ForbiddenException('Limite de 10')); // sob a trava, não

      await expect(ctx.service.compose(U1, publish(), KEY)).rejects.toThrow(ForbiddenException);

      expect(ctx.posts).toHaveLength(0);
      nothingCreated(ctx);
    });

    it('dois compose simultâneos com a última vaga da cota resultam em um sucesso e um 403', async () => {
      const ctx = build();
      ctx.connections(CONN_A);
      const limit = 1;
      ctx.planAccess.assertCanPublish.mockImplementation(async () => {
        await Promise.resolve(); // cede a vez: sem a trava os dois passariam
        if (ctx.posts.filter((p) => p.status !== 'DRAFT').length >= limit) {
          throw new ForbiddenException(`Limite de ${limit} publicações por mês`);
        }
      });

      const results = await Promise.allSettled([
        ctx.service.compose(U1, publish(), KEY),
        ctx.service.compose(U1, publish(), KEY_2),
      ]);

      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      const failed = results.find((r) => r.status === 'rejected') as PromiseRejectedResult;
      expect(failed.reason).toBeInstanceOf(ForbiddenException);
      expect(ctx.posts).toHaveLength(1);
      expect(ctx.dispatchQueue.enqueue).toHaveBeenCalledTimes(1);
    });

    it('rascunhos não consomem a cota: draft nunca chama assertCanPublish', async () => {
      const ctx = build();
      ctx.connections(CONN_A);
      ctx.planAccess.assertCanPublish.mockRejectedValue(new ForbiddenException('Limite'));

      const result = await composed(ctx, dto());

      expect(result.salesPost.status).toBe('DRAFT');
    });
  });
});

describe('ComposerController.compose (#208)', () => {
  const user = { userId: U1 } as never;
  const input = dto({ mode: 'publish' });

  it('replay responde 200; criação mantém o 201 padrão', async () => {
    const service = { compose: jest.fn() };
    const controller = new ComposerController(service as unknown as ComposerService);
    const res = { status: jest.fn() };

    service.compose.mockResolvedValueOnce({ replayed: true, salesPost: { id: 'p1' } });
    await controller.compose(user, input, 'chave-idem-0001', res as never);
    expect(res.status).toHaveBeenCalledWith(200);

    res.status.mockClear();
    service.compose.mockResolvedValueOnce({ replayed: false, salesPost: { id: 'p2' } });
    await controller.compose(user, input, 'chave-idem-0002', res as never);
    expect(res.status).not.toHaveBeenCalled();
    expect(service.compose).toHaveBeenLastCalledWith(U1, input, 'chave-idem-0002');
  });

  it('o ValidationPipe aceita mode/scheduledAt/confirmDuplicate válidos e recusa mode desconhecido e data inválida', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    const base = { productUrl: URL_OK, templateId: TEMPLATE_ID, targetIds: [CONN_A] };
    const meta = { type: 'body' as const, metatype: ComposeSalesPostDto };

    await expect(
      pipe.transform(
        {
          ...base,
          mode: 'schedule',
          scheduledAt: '2026-12-01T10:00:00.000Z',
          confirmDuplicate: true,
        },
        meta,
      ),
    ).resolves.toBeDefined();
    await expect(pipe.transform({ ...base, mode: 'enviar-ja' }, meta)).rejects.toThrow(
      BadRequestException,
    );
    await expect(
      pipe.transform({ ...base, mode: 'schedule', scheduledAt: 'amanhã' }, meta),
    ).rejects.toThrow(BadRequestException);
  });
});
