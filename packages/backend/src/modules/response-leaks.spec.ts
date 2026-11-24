import { NotFoundException } from '@nestjs/common';
import { CampaignsService } from './campaigns/campaigns.service';
import { SalesPostsService } from './automation/sales-posts.service';
import { PublicationMessageService } from './content/publication-message.service';
import { FeedbackService } from './feedback/feedback.service';
import { ProductsService } from './products/products.service';
import { PrismaService } from './shared/prisma/prisma.service';

/**
 * Regressão transversal (change fix-cross-user-data-exposure): percorre as respostas de campanhas, produtos
 * públicos, feedback, feed público e logs de admin e falha se achar a chave `credential`, a chave
 * `suggestedByUserId` ou um `userId` diferente do solicitante em `affiliateLinks`.
 *
 * O Prisma é simulado por um banco em memória que respeita `where`, `select`, `include`, `take` e `skip`:
 * um serviço que pede `connection: true` ou `affiliateLinks` sem `where: { userId }` recebe as linhas
 * inteiras e de todos os usuários, como no banco real. Só chaves exatas, em fixtures controladas.
 */

type Row = Record<string, unknown>;
type Db = Record<string, Row[]>;

interface QueryArgs {
  where?: Row;
  select?: Row;
  include?: Row;
  skip?: number;
  take?: number;
  data?: Row;
}

interface Relation {
  table: string;
  many: boolean;
  /** Campo da linha de origem. */
  local: string;
  /** Campo da linha relacionada. */
  foreign: string;
}

const one = (table: string, local: string): Relation => ({
  table,
  many: false,
  local,
  foreign: 'id',
});
const many = (table: string, foreign: string): Relation => ({
  table,
  many: true,
  local: 'id',
  foreign,
});

const RELATIONS: Record<string, Record<string, Relation>> = {
  campaign: {
    connection: one('socialConnection', 'connectionId'),
    template: one('contentTemplate', 'templateId'),
    products: many('campaignProduct', 'campaignId'),
  },
  campaignProduct: { product: one('product', 'productId') },
  product: {
    category: one('category', 'categoryId'),
    feedbacks: many('feedback', 'productId'),
    affiliateLinks: many('affiliateLink', 'productId'),
    views: many('productViewLog', 'productId'),
  },
  feedback: {
    user: one('user', 'userId'),
    product: one('product', 'productId'),
    likes: many('feedbackLike', 'feedbackId'),
  },
  feedbackLike: { user: one('user', 'userId') },
  user: { profile: { table: 'userProfile', many: false, local: 'id', foreign: 'userId' } },
  salesPost: {
    affiliateLink: one('affiliateLink', 'affiliateLinkId'),
    user: one('user', 'userId'),
    targets: many('salesPostTarget', 'salesPostId'),
  },
  salesPostTarget: {
    salesPost: one('salesPost', 'salesPostId'),
    connection: one('socialConnection', 'connectionId'),
  },
  socialConnection: { user: one('user', 'userId') },
};

const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Date);

function relatedRows(db: Db, row: Row, relation: Relation): Row[] {
  return db[relation.table].filter((other) => other[relation.foreign] === row[relation.local]);
}

function matchesScalar(value: unknown, condition: unknown): boolean {
  if (!isRow(condition)) {
    return value === condition;
  }
  return Object.entries(condition).every(([operator, expected]) => {
    switch (operator) {
      case 'in':
        return (expected as unknown[]).includes(value);
      case 'equals':
        return value === expected;
      case 'not':
        return !matchesScalar(value, expected);
      case 'contains':
        return String(value).toLowerCase().includes(String(expected).toLowerCase());
      case 'mode':
        return true;
      default:
        throw new Error(`Operador de where sem suporte no banco simulado: ${operator}`);
    }
  });
}

function matches(db: Db, table: string, row: Row, where?: Row): boolean {
  if (!where) {
    return true;
  }
  return Object.entries(where).every(([key, condition]) => {
    // Como no Prisma, `undefined` num filtro é ignorado.
    if (condition === undefined) {
      return true;
    }
    if (key === 'AND' || key === 'OR' || key === 'NOT') {
      const list = (Array.isArray(condition) ? condition : [condition]) as Row[];
      const test = (item: Row) => matches(db, table, row, item);
      if (key === 'AND') return list.every(test);
      return key === 'OR' ? list.some(test) : !list.some(test);
    }
    const relation = RELATIONS[table]?.[key];
    if (!relation) {
      return matchesScalar(row[key], condition);
    }
    const related = relatedRows(db, row, relation);
    const nested = condition as Row;
    if (relation.many) {
      return related.some((other) => matches(db, relation.table, other, nested.some as Row));
    }
    return related.length > 0 && matches(db, relation.table, related[0], nested);
  });
}

function slice(rows: Row[], args: QueryArgs): Row[] {
  const start = args.skip ?? 0;
  return rows.slice(start, args.take === undefined ? undefined : start + args.take);
}

function project(db: Db, table: string, row: Row, args: QueryArgs): Row {
  const spec = args.select ?? args.include ?? {};
  const out: Row = args.select ? {} : { ...row };
  for (const [key, value] of Object.entries(spec)) {
    if (!value) {
      continue;
    }
    const relation = RELATIONS[table]?.[key];
    if (key === '_count') {
      const counts: Row = {};
      for (const name of Object.keys((value as { select: Row }).select)) {
        counts[name] = relatedRows(db, row, RELATIONS[table][name]).length;
      }
      out._count = counts;
    } else if (relation) {
      const nested = value === true ? {} : (value as QueryArgs);
      const rows = slice(
        relatedRows(db, row, relation).filter((other) =>
          matches(db, relation.table, other, nested.where),
        ),
        nested,
      ).map((other) => project(db, relation.table, other, nested));
      out[key] = relation.many ? rows : (rows[0] ?? null);
    } else {
      out[key] = row[key];
    }
  }
  return out;
}

function delegate(db: Db, table: string) {
  const find = (args: QueryArgs = {}) =>
    db[table].filter((row) => matches(db, table, row, args.where));
  const first = async (args: QueryArgs = {}) => {
    const row = find(args)[0];
    return row ? project(db, table, row, args) : null;
  };
  return {
    findMany: async (args: QueryArgs = {}) =>
      slice(find(args), args).map((row) => project(db, table, row, args)),
    findFirst: first,
    findUnique: first,
    count: async (args: QueryArgs = {}) => find(args).length,
    aggregate: async () => ({ _avg: { rating: 4.5 } }),
    updateMany: async (args: QueryArgs) => {
      const rows = find(args);
      rows.forEach((row) => Object.assign(row, args.data));
      return { count: rows.length };
    },
    update: async (args: QueryArgs) => {
      const row = find(args)[0];
      Object.assign(row, args.data);
      return project(db, table, row, args);
    },
    create: async (args: QueryArgs) => {
      const row: Row = { id: `${table}-novo`, createdAt: new Date(), updatedAt: new Date() };
      const nestedCreates: [Relation, Row[]][] = [];
      for (const [key, value] of Object.entries(args.data ?? {})) {
        const relation = RELATIONS[table]?.[key];
        if (relation && isRow(value) && 'create' in value) {
          nestedCreates.push([relation, value.create as Row[]]);
        } else {
          row[key] = value;
        }
      }
      db[table].push(row);
      for (const [relation, items] of nestedCreates) {
        items.forEach((item, index) =>
          db[relation.table].push({
            id: `${relation.table}-novo-${index}`,
            ...item,
            [relation.foreign]: row[relation.local],
          }),
        );
      }
      return project(db, table, row, args);
    },
  };
}

function fakePrisma(db: Db): PrismaService {
  const tables = Object.fromEntries(Object.keys(db).map((table) => [table, delegate(db, table)]));
  return tables as unknown as PrismaService;
}

// ---- Fixtures ----------------------------------------------------------------------------------------------

const A = 'user-a';
const B = 'user-b';
const CREATED_AT = new Date('2026-01-01T00:00:00Z');

function buildDb(): Db {
  return {
    user: [
      { id: A, name: 'Ana', email: 'ana@example.com', role: 'USER' },
      { id: B, name: 'Bruno', email: 'bruno@example.com', role: 'USER' },
      { id: 'user-c', name: 'Carla', email: 'carla@example.com', role: 'USER' },
      { id: 'admin-1', name: 'Admin', email: 'admin@example.com', role: 'ADMIN' },
      { id: 'analyst-1', name: 'Analista', email: 'analista@example.com', role: 'ANALYST' },
    ],
    userProfile: [{ id: 'prof-b', userId: B, imageUrl: null, phone: '+55 11 99999-0000' }],
    category: [{ id: 'cat-1', name: 'Eletrônicos', createdAt: CREATED_AT }],
    product: [
      {
        id: 'p1',
        name: 'Fone',
        description: 'Fone de ouvido',
        categoryId: 'cat-1',
        status: 'APPROVED',
        price: 100,
        originalPrice: 150,
        imageUrl: null,
        suggestedByUserId: 'user-z',
        createdAt: CREATED_AT,
        updatedAt: CREATED_AT,
      },
      {
        id: 'p2',
        name: 'Produto pendente',
        description: 'Ainda em moderação',
        categoryId: 'cat-1',
        status: 'PENDING',
        price: null,
        originalPrice: null,
        imageUrl: null,
        suggestedByUserId: 'user-y',
        createdAt: CREATED_AT,
        updatedAt: CREATED_AT,
      },
    ],
    // O link de B vem primeiro: um `take: 1` sem filtro de dono devolve o dele.
    affiliateLink: [
      {
        id: 'link-b',
        userId: B,
        productId: 'p1',
        marketplace: 'AMAZON',
        input: 'https://b.test/entrada-b',
        generatedUrl: 'https://b.test/tag-b',
        couponId: null,
      },
      {
        id: 'link-a',
        userId: A,
        productId: 'p1',
        marketplace: 'AMAZON',
        input: 'https://a.test/entrada-a',
        generatedUrl: 'https://a.test/tag-a',
        couponId: null,
      },
    ],
    socialConnection: [
      {
        id: 'conn-a',
        userId: A,
        platform: 'TELEGRAM',
        label: 'Canal da Ana',
        credential: 'enc:segredo-a',
        isActive: true,
      },
      {
        id: 'conn-b',
        userId: B,
        platform: 'DISCORD',
        label: 'Canal do Bruno',
        credential: 'enc:segredo-b',
        isActive: true,
      },
      {
        id: 'conn-wa',
        userId: A,
        platform: 'WHATSAPP_ASSISTED',
        label: 'Grupo Ofertas Tech',
        credential: 'enc:{}',
        isActive: true,
      },
      {
        id: 'conn-feed',
        userId: B,
        platform: 'SAAS_FEED',
        label: 'Feed',
        credential: 'enc:segredo-feed',
        isActive: true,
      },
    ],
    contentTemplate: [{ id: 'tpl-a', userId: A, name: 'Modelo', body: '{nome} {link}' }],
    campaign: [
      {
        id: 'camp-a',
        userId: A,
        name: 'Campanha da Ana',
        status: 'PAUSED',
        approvalMode: 'AUTOMATIC',
        templateId: 'tpl-a',
        connectionId: 'conn-a',
        intervalMinutes: 60,
        minPrice: null,
        maxPrice: null,
        minDiscountPercent: null,
        minRating: null,
        createdAt: CREATED_AT,
        updatedAt: CREATED_AT,
      },
    ],
    campaignProduct: [{ id: 'cp-1', campaignId: 'camp-a', productId: 'p1', createdAt: CREATED_AT }],
    feedback: [
      {
        id: 'fb-b',
        userId: B,
        productId: 'p1',
        rating: 5,
        comment: 'Ótimo',
        createdAt: CREATED_AT,
        updatedAt: CREATED_AT,
      },
      {
        id: 'fb-a',
        userId: A,
        productId: 'p1',
        rating: 4,
        comment: 'Bom',
        createdAt: CREATED_AT,
        updatedAt: CREATED_AT,
      },
      // Review de produto que ainda não foi aprovado (p2 está PENDING).
      {
        id: 'fb-p',
        userId: B,
        productId: 'p2',
        rating: 1,
        comment: 'Em moderação',
        createdAt: CREATED_AT,
        updatedAt: CREATED_AT,
      },
    ],
    feedbackLike: [
      { id: 'like-1', userId: A, feedbackId: 'fb-b', createdAt: CREATED_AT },
      { id: 'like-2', userId: 'user-c', feedbackId: 'fb-b', createdAt: CREATED_AT },
      { id: 'like-3', userId: B, feedbackId: 'fb-a', createdAt: CREATED_AT },
    ],
    productViewLog: [{ id: 'view-1', productId: 'p1' }],
    salesPost: [
      {
        id: 'sp-a',
        userId: A,
        affiliateLinkId: 'link-a',
        message: 'Oferta da Ana',
        imageUrl: null,
        status: 'ASSISTED',
        createdAt: CREATED_AT,
      },
      {
        id: 'sp-1',
        userId: B,
        affiliateLinkId: 'link-b',
        message: 'Oferta do Bruno',
        imageUrl: null,
        status: 'SENT',
        createdAt: CREATED_AT,
      },
    ],
    salesPostTarget: [
      {
        id: 'st-a',
        salesPostId: 'sp-a',
        connectionId: 'conn-wa',
        status: 'ASSISTED',
        sentAt: null,
        errorMessage: null,
        message: 'Oferta da Ana 🔥 & cia',
        claimedAt: null,
      },
      {
        id: 'st-1',
        salesPostId: 'sp-1',
        connectionId: 'conn-feed',
        status: 'SENT',
        sentAt: CREATED_AT,
        errorMessage: null,
      },
    ],
  };
}

// ---- Varredura ---------------------------------------------------------------------------------------------

const FORBIDDEN_KEYS = ['credential', 'suggestedByUserId'];

/** Caminhos em que a resposta traz chave proibida ou link de afiliado de outro usuário. */
function leaksIn(value: unknown, requesterId: string, path = '$'): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => leaksIn(item, requesterId, `${path}[${index}]`));
  }
  if (!isRow(value)) {
    return [];
  }
  return Object.entries(value).flatMap(([key, child]) => {
    const here = `${path}.${key}`;
    const found: string[] = [];
    if (FORBIDDEN_KEYS.includes(key)) {
      found.push(`${here}: chave proibida`);
    }
    if (key === 'affiliateLinks' && Array.isArray(child)) {
      child.forEach((link, index) => {
        if (isRow(link) && link.userId !== undefined && link.userId !== requesterId) {
          found.push(`${here}[${index}].userId = ${String(link.userId)}: link de outro usuário`);
        }
      });
    }
    return [...found, ...leaksIn(child, requesterId, here)];
  });
}

const serialized = (value: unknown) => JSON.stringify(value);

// ---- Specs -------------------------------------------------------------------------------------------------

describe('respostas sem credencial, sem identidade interna e sem recurso de terceiros', () => {
  let db: Db;
  let prisma: PrismaService;

  beforeEach(() => {
    db = buildDb();
    prisma = fakePrisma(db);
  });

  describe('campanhas (POST, GET, GET :id, PUT)', () => {
    let service: CampaignsService;

    beforeEach(() => {
      const queue = { upsertRepeatable: jest.fn(), removeRepeatable: jest.fn() };
      service = new CampaignsService(
        prisma,
        {} as never,
        {} as never,
        queue as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
      );
    });

    const responses: [string, (service: CampaignsService) => Promise<unknown>][] = [
      [
        'POST /campaigns',
        (s) =>
          s.create(A, {
            name: 'Nova',
            templateId: 'tpl-a',
            connectionId: 'conn-a',
            intervalMinutes: 60,
            productIds: ['p1'],
          }),
      ],
      ['GET /campaigns', (s) => s.findAll(A)],
      ['GET /campaigns/:id', (s) => s.findOne(A, 'camp-a')],
      ['PUT /campaigns/:id', (s) => s.update(A, 'camp-a', { intervalMinutes: 30 })],
    ];

    it.each(responses)(
      '%s: sem credential, suggestedByUserId nem link de terceiros',
      async (_n, call) => {
        const response = await call(service);

        expect(leaksIn(response, A)).toEqual([]);
        expect(serialized(response)).not.toContain('b.test');
        expect(serialized(response)).not.toContain(B);
      },
    );

    const linksOf = (campaign: unknown) =>
      (campaign as { products: { product: { affiliateLinks: Row[] } }[] }).products[0].product
        .affiliateLinks;

    it('GET /campaigns/:id: produto com link de A e de B devolve só o de A, só com id, marketplace e generatedUrl', async () => {
      expect(linksOf(await service.findOne(A, 'camp-a'))).toEqual([
        { id: 'link-a', marketplace: 'AMAZON', generatedUrl: 'https://a.test/tag-a' },
      ]);
    });

    it('GET /campaigns/:id: produto só com link de outros usuários devolve affiliateLinks vazio', async () => {
      db.affiliateLink = db.affiliateLink.filter((link) => link.userId !== A);

      expect(linksOf(await service.findOne(A, 'camp-a'))).toEqual([]);
    });
  });

  describe('produtos públicos (GET /products, /products/:id, /products/stats)', () => {
    let service: ProductsService;

    beforeEach(() => {
      jest.spyOn(Math, 'random').mockReturnValue(0);
      service = new ProductsService(prisma, {} as never, {} as never);
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    const responses: [string, (service: ProductsService) => Promise<unknown>][] = [
      ['GET /products', (s) => s.findAll()],
      ['GET /products/:id', (s) => s.findOne('p1')],
      ['GET /products/stats', (s) => s.getStats()],
    ];

    it.each(responses)('%s: sem suggestedByUserId', async (_n, call) => {
      expect(leaksIn(await call(service), A)).toEqual([]);
    });

    it('GET /public-api/products/random: link só do dono da chave', async () => {
      const response = await service.findRandomApproved(undefined, A);

      expect(leaksIn(response, A)).toEqual([]);
      expect(serialized(response)).toContain('a.test/tag-a');
      expect(serialized(response)).not.toContain('b.test');
    });

    it('GET /public-api/products/random: dono sem link recebe lista vazia, nunca o link de outro', async () => {
      const response = await service.findRandomApproved(undefined, 'user-c');

      expect(response.affiliateLinks).toEqual([]);
      expect(serialized(response)).not.toContain('b.test');
    });
  });

  describe('feedback (create, findAll, findOne, update, getStats)', () => {
    let service: FeedbackService;

    beforeEach(() => {
      service = new FeedbackService(prisma);
    });

    const responses: [string, (service: FeedbackService) => Promise<unknown>][] = [
      [
        'POST /feedback',
        (s) => s.create('user-c', { productId: 'p1', rating: 5, comment: 'Gostei' }),
      ],
      ['GET /feedback', (s) => s.findAll(A)],
      ['GET /feedback/:id', (s) => s.findOne('fb-b')],
      ['PATCH /feedback/:id', (s) => s.update('fb-a', A, { comment: 'Editado' })],
      ['GET /feedback/stats', (s) => s.getStats()],
    ];

    it.each(responses)('%s: sem suggestedByUserId vindo do produto', async (_n, call) => {
      expect(leaksIn(await call(service), A)).toEqual([]);
    });

    it('GET /feedback: cada feedback.product tem exatamente id e name, só de produto aprovado', async () => {
      const { feedbacks } = await service.findAll(A);

      expect(feedbacks.length).toBeGreaterThan(0);
      feedbacks.forEach((feedback) => {
        expect(Object.keys(feedback.product).sort()).toEqual(['id', 'name']);
        expect(feedback.productId).not.toBe('p2');
      });
    });

    it('GET /feedback?productId=<produto PENDING>: lista vazia e total 0', async () => {
      const result = await service.findAll(A, 1, 10, 'p2');

      expect(result.feedbacks).toEqual([]);
      expect(result.meta.total).toBe(0);
    });

    it('GET /feedback/:id de feedback de produto PENDING: 404', async () => {
      await expect(service.findOne('fb-p')).rejects.toThrow(NotFoundException);
    });

    it('POST /feedback/:id/like em feedback de produto PENDING: 404 e nada é gravado', async () => {
      const likesBefore = db.feedbackLike.length;

      await expect(service.toggleLike(A, 'fb-p')).rejects.toThrow(NotFoundException);

      expect(db.feedbackLike).toHaveLength(likesBefore);
    });

    it('GET /feedback/stats: os feedbacks recentes não incluem produto não aprovado', async () => {
      const { recentFeedbacks } = await service.getStats();

      expect(recentFeedbacks.map((feedback) => feedback.id)).not.toContain('fb-p');
    });

    it('GET /feedback/:id e PATCH /feedback/:id: sem quem curtiu, só _count.likes', async () => {
      const detail = await service.findOne('fb-b');
      const updated = await service.update('fb-a', A, { comment: 'Editado' });

      const likesCountOf = (response: unknown) =>
        (response as { _count?: { likes: number } })._count?.likes;
      for (const response of [detail, updated]) {
        expect(response).not.toHaveProperty('likes');
        expect(likesCountOf(response)).toBeGreaterThan(0);
      }
      expect(serialized(detail)).not.toContain('user-c');
      expect(serialized(updated)).not.toContain(B);
    });
  });

  describe('envio assistido do WhatsApp (automation/posts, #176)', () => {
    let service: SalesPostsService;
    const targetStatus = (id: string) => db.salesPostTarget.find((row) => row.id === id)?.status;
    const postStatus = (id: string) => db.salesPost.find((row) => row.id === id)?.status;

    beforeEach(() => {
      service = new SalesPostsService(
        prisma,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        new PublicationMessageService({ resolveForTarget: async () => '' } as never),
        {} as never,
      );
    });

    it('GET /automation/posts/:id do dono: assisted com texto e wa.me, sem credencial e sem dado de outro usuário', async () => {
      const post = await service.findOne(A, 'sp-a');

      expect(leaksIn(post, A)).toEqual([]);
      expect(serialized(post)).not.toContain('enc:');
      expect(post.targets).toHaveLength(1);
      // O texto do destino assistido é o final, o mesmo do envio: o post tem link de afiliado, então leva o aviso.
      const finalText = 'Oferta da Ana 🔥 & cia\n\n(link de afiliado)';
      expect(post.targets[0].assisted).toEqual({
        text: finalText,
        waMeUrl: `https://wa.me/?text=${encodeURIComponent(finalText)}`,
      });
      expect(post.targets[0]).not.toHaveProperty('message');
      expect(serialized(post)).not.toContain(B);
    });

    it('GET /automation/posts/:id de outro usuário: 404, sem texto nem link do dono', async () => {
      await expect(service.findOne(B, 'sp-a')).rejects.toThrow(NotFoundException);
    });

    it('POST confirm-sent de outro usuário: 404 e o destino segue ASSISTED', async () => {
      await expect(service.confirmAssistedSent(B, 'sp-a', 'st-a')).rejects.toThrow(
        NotFoundException,
      );

      expect(targetStatus('st-a')).toBe('ASSISTED');
      expect(postStatus('sp-a')).toBe('ASSISTED');
    });

    it('POST confirm-sent com o destino de um post e o id de outro post: 404', async () => {
      await expect(service.confirmAssistedSent(A, 'sp-1', 'st-a')).rejects.toThrow(
        NotFoundException,
      );

      expect(targetStatus('st-a')).toBe('ASSISTED');
    });

    it('POST confirm-sent do dono: destino e post ficam SENT, e a resposta não vaza credencial', async () => {
      const post = await service.confirmAssistedSent(A, 'sp-a', 'st-a');

      expect(targetStatus('st-a')).toBe('SENT');
      expect(postStatus('sp-a')).toBe('SENT');
      expect(leaksIn(post, A)).toEqual([]);
      expect(post.targets[0]).not.toHaveProperty('assisted');
    });
  });

  describe('feed público e logs de admin (automation/posts)', () => {
    let service: SalesPostsService;

    beforeEach(() => {
      service = new SalesPostsService(
        prisma,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
      );
    });

    it('GET feed/public: sem credential e sem identificar o autor', async () => {
      const feed = await service.getPublicFeed();

      expect(feed).toHaveLength(1);
      expect(leaksIn(feed, A)).toEqual([]);
      feed.forEach((post) => expect(post).not.toHaveProperty('user'));
    });

    it('GET admin/logs como ADMIN: sem credential; o e-mail do dono continua visível só para ele', async () => {
      const logs = await service.findAllLogsForAdmin(undefined, undefined, 'admin-1');

      expect(leaksIn(logs, 'admin-1')).toEqual([]);
      expect(serialized(logs)).toContain('bruno@example.com');
    });

    it('GET admin/logs como ANALYST: sem credential e sem e-mail', async () => {
      const logs = await service.findAllLogsForAdmin(undefined, undefined, 'analyst-1');

      expect(leaksIn(logs, 'analyst-1')).toEqual([]);
      expect(serialized(logs)).not.toContain('"email"');
      expect(serialized(logs)).not.toContain('bruno@example.com');
    });
  });
});
