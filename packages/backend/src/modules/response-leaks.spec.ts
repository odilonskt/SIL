import { SalesPostsService } from './automation/sales-posts.service';
import { CampaignsService } from './campaigns/campaigns.service';
import { FeedbackService } from './feedback/feedback.service';
import { ProductsService } from './products/products.service';

// Regressão transversal (#35): percorre as consultas que montam as respostas de campanhas, produtos públicos,
// feedback, feed público e logs de admin e falha se alguma pedir credencial, `suggestedByUserId`, relação
// inteira (`include: true`) ou `affiliateLinks`/`likes` sem `where.userId` do solicitante. O Prisma é simulado:
// o que vale aqui é o `select`/`include` enviado, que decide o que o banco devolve.
// Limite: um campo novo pedido por outro caminho (fora dos métodos listados) não é visto por este teste.

const VIEWER = 'user-1';

interface Call {
  model: string;
  method: string;
  args: Record<string, unknown> | undefined;
}

const ROW = {
  id: 'x',
  userId: VIEWER,
  status: 'APPROVED',
  approvalMode: 'MANUAL',
  intervalMinutes: 60,
  connection: { isActive: true },
  products: [],
};

// Valores devolvidos só para o fluxo do serviço seguir até a consulta da resposta.
const OVERRIDES: Record<string, unknown> = {
  'feedback.findFirst': null,
  'product.findMany': [{ id: 'prod-1' }],
  'product.count': 1,
  'feedback.count': 1,
  'feedback.aggregate': { _avg: { rating: null } },
};

function recordingPrisma() {
  const calls: Call[] = [];
  const prisma = new Proxy(
    {},
    {
      get: (_target, model: string) =>
        new Proxy(
          {},
          {
            get: (_m, method: string) => (args?: Call['args']) => {
              calls.push({ model, method, args });
              const key = `${model}.${method}`;
              if (key in OVERRIDES) return Promise.resolve(OVERRIDES[key]);
              if (method === 'findMany' || method === 'groupBy') return Promise.resolve([]);
              if (method === 'count') return Promise.resolve(0);
              if (method === 'updateMany') return Promise.resolve({ count: 1 });
              return Promise.resolve(ROW);
            },
          },
        ),
    },
  );
  return { prisma, calls };
}

const WHOLE_RELATION = ['connection', 'product', 'affiliateLinks', 'likes', 'user', 'category'];
const NEEDS_OWNER_FILTER = ['affiliateLinks', 'likes'];

function findLeaks(node: unknown, path = '$'): string[] {
  if (Array.isArray(node)) return node.flatMap((v, i) => findLeaks(v, `${path}[${i}]`));
  if (!node || typeof node !== 'object') return [];
  return Object.entries(node).flatMap(([key, value]) => {
    // `_count: { select: { likes: true } }` é só contagem.
    if (key === '_count') return [];
    const here = `${path}.${key}`;
    const found: string[] = [];
    if (key === 'credential' && value) found.push(`${here}: credencial pedida`);
    if (key === 'suggestedByUserId' && value) found.push(`${here}: id interno de quem sugeriu`);
    if (WHOLE_RELATION.includes(key) && value === true) {
      found.push(`${here}: relação inteira (use select)`);
    }
    if (
      NEEDS_OWNER_FILTER.includes(key) &&
      typeof value === 'object' &&
      (value as { where?: { userId?: unknown } })?.where?.userId !== VIEWER
    ) {
      found.push(`${here}: sem where.userId do solicitante`);
    }
    return [...found, ...findLeaks(value, here)];
  });
}

function leaksIn(calls: Call[]): string[] {
  const productQueriesWithoutSelect = calls
    .filter(
      (c) => c.model === 'product' && ['findMany', 'findUnique', 'findFirst'].includes(c.method),
    )
    .filter((c) => !c.args?.select || c.args.include)
    .map((c) => `product.${c.method}: sem select explícito`);
  return [
    ...calls.flatMap((c) => findLeaks(c.args, `${c.model}.${c.method}`)),
    ...productQueriesWithoutSelect,
  ];
}

type Invoke = Record<string, (...args: unknown[]) => Promise<unknown>>;

describe('respostas sem credencial nem dado de outro usuário (#35)', () => {
  it('campanhas: create, findAll, findOne e update', async () => {
    const { prisma, calls } = recordingPrisma();
    const service = new CampaignsService(
      prisma as never,
      {} as never,
      {} as never,
      { upsertRepeatable: jest.fn(), removeRepeatable: jest.fn() } as never,
      {} as never,
      {} as never,
    ) as unknown as Invoke;

    await service.create(VIEWER, {
      name: 'c',
      templateId: 't1',
      connectionId: 'conn-1',
      productIds: ['prod-1'],
      intervalMinutes: 60,
      approvalMode: 'MANUAL',
    });
    await service.findAll(VIEWER);
    await service.findOne(VIEWER, 'camp-1');
    await service.update(VIEWER, 'camp-1', { name: 'n' });

    expect(calls.filter((c) => c.model === 'campaign').length).toBeGreaterThanOrEqual(4);
    expect(leaksIn(calls)).toEqual([]);
  });

  it('produtos públicos: findAll, findOne, getStats e findRandomApproved', async () => {
    const { prisma, calls } = recordingPrisma();
    const service = new ProductsService(
      prisma as never,
      {} as never,
      {
        claimOnce: jest.fn(),
      } as never,
    ) as unknown as Invoke;

    await service.findAll();
    await service.findOne('prod-1');
    await service.getStats();
    await service.findRandomApproved(undefined, VIEWER);

    expect(calls.filter((c) => c.model === 'product').length).toBeGreaterThanOrEqual(4);
    expect(leaksIn(calls)).toEqual([]);
  });

  it('feedback: create, findAll, findOne, update, toggleLike e getStats', async () => {
    const { prisma, calls } = recordingPrisma();
    const service = new FeedbackService(prisma as never) as unknown as Invoke;

    await service.create(VIEWER, { productId: 'prod-1', rating: 5, comment: 'ok' });
    await service.findAll(VIEWER);
    await service.findOne('fb-1');
    await service.update('fb-1', VIEWER, { comment: 'n' });
    await service.toggleLike(VIEWER, 'fb-1');
    await service.getStats();

    expect(calls.filter((c) => c.model === 'feedback').length).toBeGreaterThanOrEqual(6);
    expect(leaksIn(calls)).toEqual([]);
  });

  it('logs de admin para ANALYST (sem e-mail) e feed público (sem user)', async () => {
    const { prisma, calls } = recordingPrisma();
    const service = new SalesPostsService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    ) as unknown as Invoke;

    await service.findAllLogsForAdmin(undefined, undefined, 'ANALYST');
    await service.getPublicFeed();

    expect(calls).toHaveLength(2);
    const [logs, feed] = calls;
    expect(JSON.stringify(logs.args)).not.toContain('"email"');
    expect(JSON.stringify(feed.args)).not.toContain('"user"');
    expect(leaksIn(calls)).toEqual([]);
  });

  it('o detector acusa credencial, suggestedByUserId e link sem filtro de dono (guarda do próprio teste)', () => {
    const leaks = findLeaks({
      include: {
        connection: true,
        products: { select: { product: { select: { affiliateLinks: { select: { id: true } } } } } },
      },
      select: { credential: true, suggestedByUserId: true },
    });

    expect(leaks).toHaveLength(4);
  });
});
