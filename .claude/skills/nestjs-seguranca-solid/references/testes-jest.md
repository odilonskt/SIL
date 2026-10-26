# Testes com Jest

## Índice
1. O que testar e em que camada
2. Configuração
3. Mocks tipados (sem `any`)
4. Testes unitários: policy, service, DTO, filtro, extensão
5. Testes de jobs: idempotência e revalidação
6. Testes e2e de segurança
7. Concorrência
8. Convenções e CI

---

## 1. O que testar e em que camada

| Camada | O que prova | Ferramenta | Banco |
|---|---|---|---|
| **Unit, domínio puro** | Policy, cálculos, transições, guards de escrita | Jest | não |
| **Unit, service** | Orquestração: escopo antes da regra, erros certos, chamadas certas | Jest + mocks tipados | mock |
| **Integração, repositório** | Queries com escopo de verdade, constraints, `count`, extensão safe-write | Jest + Postgres de teste | real |
| **E2E** | A API inteira: guards, pipes, filtro, 401/404/400, sem vazamento | Jest + supertest | real |

Mocks provam que o código **chama** o repositório com `userId`. Só o banco real prova que a query **filtra** por `userId`. Para ownership e delete, os testes de integração e e2e são obrigatórios; o unitário sozinho não basta.

**Testes de segurança obrigatórios** (cada item corresponde a uma referência desta skill):
- Usuário B → recurso de A → 404 em GET, PATCH, DELETE e ações (`regras-negocio-backend.md`).
- ID de relação alheia no body → 404.
- Campos proibidos no body (`userId`, `statusCode`, `price`) → 400.
- Rota sem `@Public()` e sem token → 401.
- `deleteMany`/`updateMany` com `where` vazio ou `undefined` → bloqueado (`escrita-segura.md`).
- Transição de status inválida → 422 (`modelagem-relacional.md`).
- Job processado duas vezes → um único efeito (`filas-jobs.md`).
- Duas requests simultâneas no último crédito → só uma passa.
- Erro 500 → resposta sem stack, SQL ou mensagem interna (`validacao-erros.md`).

## 2. Configuração

```bash
npm i -D jest @types/jest ts-jest jest-mock-extended supertest @types/supertest
```

```typescript
// jest.config.ts (unit)
import type { Config } from 'jest';

const config: Config = {
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/../tsconfig.json' }] }, // type-check nos testes
  moduleFileExtensions: ['ts', 'js', 'json'],
  testEnvironment: 'node',
  clearMocks: true,
  restoreMocks: true,
  collectCoverageFrom: ['**/*.ts', '!**/*.module.ts', '!main.ts', '!**/*.dto.ts'],
  coverageThreshold: {
    global: { branches: 80, functions: 80, lines: 85, statements: 85 },
    './src/common/': { branches: 95, lines: 95 },   // guards, filtros, safe-write: quase tudo coberto
  },
};
export default config;
```

```typescript
// test/jest-e2e.config.ts
const config: Config = {
  rootDir: '..',
  testRegex: 'test/.*\\.e2e-spec\\.ts$',
  transform: { '^.+\\.ts$': 'ts-jest' },
  testEnvironment: 'node',
  globalSetup: '<rootDir>/test/global-setup.ts', // migra + seed do banco de teste
  maxWorkers: 1,                                 // banco compartilhado: serial é mais simples e estável
};
```

Use `ts-jest` (com type-check) para os testes pegarem `any` e erros de tipo. Se a suíte ficar lenta, rode `tsc --noEmit` no CI e troque o transform por `@swc/jest`.

## 3. Mocks tipados (sem `any`)

```typescript
import { mock, mockDeep, type MockProxy, type DeepMockProxy } from 'jest-mock-extended';

let repo: MockProxy<CampaignsRepository>;
let prisma: DeepMockProxy<AppPrismaClient>;

beforeEach(() => {
  repo = mock<CampaignsRepository>();
  prisma = mockDeep<AppPrismaClient>();
});
```

Evite:
- `{ findOne: jest.fn() } as any` → quando o método muda de assinatura, o teste continua passando e mente.
- `jest.fn<any, any>()` → use `jest.fn<ReturnType<Fn>, Parameters<Fn>>()` ou `mock<T>()`.
- `as unknown as T` em fixture → use factories tipadas (seção 6).

Módulo de teste do Nest com os mocks:
```typescript
const moduleRef = await Test.createTestingModule({
  providers: [
    CampaignsService,
    CampaignPolicy,
    { provide: CampaignsRepository, useValue: repo },
    { provide: PlanAccessChecker, useValue: planAccess },
    { provide: LookupCache, useValue: lookups },
    { provide: CLOCK, useValue: { now: () => new Date('2026-01-01T00:00:00Z') } }, // tempo determinístico
  ],
}).compile();
service = moduleRef.get(CampaignsService);
```

## 4. Testes unitários

> Com DDD (`ddd.md` §14): agregados e VOs têm testes **puros** (sem Nest, sem mocks); casos de uso preferem **repositório em memória** que implementa a interface (com escopo por dono) a mocks de chamada.

### Policy (domínio puro): `test.each` para a matriz de regras
```typescript
describe('CampaignPolicy.assertCanTransition', () => {
  const lookups = mock<LookupCache>();
  const policy = new CampaignPolicy(lookups);

  beforeEach(() => {
    lookups.campaignTransitions.mockResolvedValue(new Set(['DRAFT>ACTIVE', 'ACTIVE>PAUSED', 'PAUSED>ACTIVE']));
  });

  test.each([
    ['DRAFT', 'ACTIVE'],
    ['ACTIVE', 'PAUSED'],
    ['PAUSED', 'ACTIVE'],
  ])('permite %s → %s', async (from, to) => {
    await expect(policy.assertCanTransition(from, to)).resolves.toBeUndefined();
  });

  test.each([
    ['ARCHIVED', 'ACTIVE'],
    ['DRAFT', 'PAUSED'],
    ['ACTIVE', 'ACTIVE'],
  ])('bloqueia %s → %s', async (from, to) => {
    await expect(policy.assertCanTransition(from, to)).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
  });
});
```

### Service: ordem das barreiras e escopo
```typescript
describe('CampaignsService.activate', () => {
  const user: AuthUser = { userId: 'u-1' as UserId, role: 'USER', planCode: 'PRO' };
  const id = 'c-1' as CampaignId;

  it('busca com escopo do dono', async () => {
    repo.getOwnedOrThrow.mockResolvedValue(campaignView({ statusCode: 'DRAFT' }));
    await service.activate(user, id);
    expect(repo.getOwnedOrThrow).toHaveBeenCalledWith('u-1', 'c-1');
    expect(repo.updateOwned).toHaveBeenCalledWith('u-1', 'c-1', expect.objectContaining({ statusCode: 'ACTIVE' }));
  });

  it('recurso alheio/inexistente → NotFound, sem avaliar regra nem plano', async () => {
    repo.getOwnedOrThrow.mockRejectedValue(new NotFoundError('Campaign', id));
    await expect(service.activate(user, id)).rejects.toBeInstanceOf(NotFoundError);
    expect(planAccess.assertCanActivateCampaign).not.toHaveBeenCalled(); // escopo vem antes da regra
    expect(repo.updateOwned).not.toHaveBeenCalled();
  });

  it('plano sem permissão → não escreve', async () => {
    repo.getOwnedOrThrow.mockResolvedValue(campaignView({ statusCode: 'DRAFT' }));
    planAccess.assertCanActivateCampaign.mockRejectedValue(new PlanLimitExceededError('campanhas ativas'));
    await expect(service.activate(user, id)).rejects.toBeInstanceOf(PlanLimitExceededError);
    expect(repo.updateOwned).not.toHaveBeenCalled();
  });
});
```

Teste o **comportamento observável** (o que foi escrito, o que foi lançado). Não teste detalhes internos que mudariam num refactor legítimo.

### DTO: o `ValidationPipe` com a mesma config de produção
```typescript
import { globalValidationPipe } from '../common/pipes/validation'; // mesma instância/config do main.ts

const validate = (value: unknown) =>
  globalValidationPipe.transform(value, { type: 'body', metatype: CreateCampaignDto });

it('rejeita campos que o cliente não controla', async () => {
  await expect(validate({ name: 'Black Friday', channelCode: 'TELEGRAM', userId: 'outro' }))
    .rejects.toBeInstanceOf(BadRequestException);
});

it.each([
  [{ name: 'ab', channelCode: 'TELEGRAM' }],             // curto demais
  [{ name: 'x'.repeat(101), channelCode: 'TELEGRAM' }],  // longo demais
  [{ name: 'ok', channelCode: 'drop table' }],           // formato inválido
])('rejeita entrada inválida %#', async (body) => {
  await expect(validate(body)).rejects.toBeInstanceOf(BadRequestException);
});
```

Exporte a config do pipe de um arquivo único, usado pelo `main.ts` e pelos testes. Se o teste montar o pipe com outra config, ele testa outra aplicação.

### Guard de escrita (safe-write)
Exporte a função `guard` da extensão para testá-la isoladamente:
```typescript
describe('safe-write guard', () => {
  test.each<[string, unknown]>([
    ['where vazio', {}],
    ['where ausente', undefined],
    ['userId undefined', { userId: undefined }],
    ['id undefined aninhado', { AND: [{ userId: 'u-1' }, { id: undefined }] }],
    ['sem escopo', { id: 'c-1' }],
  ])('bloqueia: %s', (_, where) => {
    expect(() => guard('Campaign', 'deleteMany', where)).toThrow(/safe-write/);
  });

  test.each<[string, unknown]>([
    ['id + userId', { id: 'c-1', userId: 'u-1' }],
    ['escopo em AND', { AND: [{ userId: 'u-1' }, { statusCode: 'DRAFT' }] }],
  ])('permite: %s', (_, where) => {
    expect(() => guard('Campaign', 'deleteMany', where)).not.toThrow();
  });
});
```

### Filtro de exceções: sem vazamento
```typescript
it('500 não expõe mensagem interna', () => {
  const { host, res } = httpHostMock();
  filter.catch(new Error('connect ECONNREFUSED 10.0.0.5:5432 password=...'), host);
  expect(res.status).toHaveBeenCalledWith(500);
  const body = res.json.mock.calls[0]?.[0] as Record<string, unknown>;
  expect(JSON.stringify(body)).not.toMatch(/ECONNREFUSED|password|stack/);
  expect(body).toMatchObject({ code: 'INTERNAL_ERROR' });
});

it('P2002 → 409 sem detalhes do Prisma', () => {
  const { host, res } = httpHostMock();
  filter.catch(new Prisma.PrismaClientKnownRequestError('Unique constraint failed on (email)', { code: 'P2002', clientVersion: 'test' }), host);
  expect(res.status).toHaveBeenCalledWith(409);
});
```

## 5. Testes de jobs

### Idempotência (integração com banco real)
```typescript
it('processar o mesmo job 2x publica uma vez', async () => {
  const { salesPostId, slot } = await factory.pendingDispatch();
  const job = fakeJob({ salesPostId, slot: slot.toISOString() });

  await processor.process(job);
  await processor.process(job);

  expect(publisher.publish).toHaveBeenCalledTimes(1);
  const d = await prisma.dispatch.findUniqueOrThrow({ where: { salesPostId_slot: { salesPostId, slot } } });
  expect(d.statusCode).toBe('SENT');
});

it('dois workers ao mesmo tempo publicam uma vez', async () => {
  const { salesPostId, slot } = await factory.pendingDispatch();
  const job = fakeJob({ salesPostId, slot: slot.toISOString() });
  await Promise.all([processor.process(job), processor.process(job)]);
  expect(publisher.publish).toHaveBeenCalledTimes(1);
});
```

### Revalidação
```typescript
it('não publica se o plano perdeu acesso depois de enfileirar', async () => {
  const { salesPostId, slot, userId } = await factory.pendingDispatch();
  await factory.downgradePlan(userId, 'FREE');
  await expect(processor.process(fakeJob({ salesPostId, slot: slot.toISOString() }))).rejects.toThrow();
  expect(publisher.publish).not.toHaveBeenCalled();
});

it('payload inválido → UnrecoverableError (sem retry)', async () => {
  await expect(processor.process(fakeJob({ salesPostId: 123 }))).rejects.toBeInstanceOf(UnrecoverableError);
});
```

`fakeJob` retorna `Job<unknown>` tipado (via `mock<Job<unknown>>({ id: '1', data, attemptsMade: 0 })`), e não um `any`.

## 6. Testes e2e de segurança

### A mesma app de produção
```typescript
// src/app.setup.ts — usado pelo main.ts E pelos testes
export function configureApp(app: INestApplication): void {
  app.use(helmet());
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(globalValidationPipe);
  // guards/filtros globais vêm do AppModule (APP_GUARD/APP_FILTER)
}
```

```typescript
// test/utils/app.ts
export async function createTestApp() {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(CHANNEL_PUBLISHERS).useValue([fakePublisher]) // só integrações externas são falsas
    .compile();
  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  return { app, http: request(app.getHttpServer()), prisma: app.get(PrismaService) };
}
```

Não mocke os guards, pipes ou o banco no e2e. O objetivo é provar que eles funcionam juntos.

### Factories tipadas e tokens
```typescript
export const factory = (prisma: AppPrismaClient) => ({
  user: (over: Partial<Prisma.UserCreateInput> = {}) =>
    prisma.user.create({ data: { email: `${randomUUID()}@t.dev`, name: 'Teste', planCode: 'PRO', ...over } }),
  campaign: (userId: string, over: Partial<Prisma.CampaignUncheckedCreateInput> = {}) =>
    prisma.campaign.create({ data: { userId, name: 'Campanha', statusCode: 'DRAFT', channelCode: 'TELEGRAM', ...over } }),
});

export const tokenFor = (app: INestApplication, userId: string) =>
  app.get(JwtService).sign({ sub: userId, role: 'USER', plan: 'PRO' });
```

### Matriz de ownership reutilizável
Um helper roda o mesmo cenário para todas as rotas de um recurso. Rota nova = uma linha nova na matriz.

```typescript
// test/utils/ownership.ts
export interface OwnedRoute {
  method: 'get' | 'patch' | 'delete' | 'post';
  path: (id: string) => string;
  body?: Record<string, unknown>;
}

export function describeOwnership(
  resource: string,
  routes: OwnedRoute[],
  ctx: () => { http: TestAgent; ownerResourceId: string; otherToken: string; stillIntact: () => Promise<boolean> },
) {
  describe(`${resource}: isolamento entre usuários`, () => {
    test.each(routes)('$method $path → 404 para outro usuário', async ({ method, path, body }) => {
      const { http, ownerResourceId, otherToken, stillIntact } = ctx();
      await http[method](`/api/v1${path(ownerResourceId)}`)
        .set('Authorization', `Bearer ${otherToken}`)
        .send(body ?? {})
        .expect(404);
      expect(await stillIntact()).toBe(true); // nada foi alterado ou apagado
    });
  });
}
```

```typescript
// test/campaigns.e2e-spec.ts
describeOwnership('Campaign', [
  { method: 'get',    path: (id) => `/campaigns/${id}` },
  { method: 'patch',  path: (id) => `/campaigns/${id}`, body: { name: 'Invadido' } },
  { method: 'delete', path: (id) => `/campaigns/${id}` },
  { method: 'post',   path: (id) => `/campaigns/${id}/activate` },
  { method: 'post',   path: (id) => `/campaigns/${id}/pause` },
], () => ctx);
```

### Outros cenários essenciais
```typescript
it('sem token → 401', () => http.get('/api/v1/campaigns').expect(401));

it('listagem não retorna dados de outro usuário, mesmo com filtros', async () => {
  const res = await http.get('/api/v1/campaigns?statusCode=DRAFT&search=a')
    .set('Authorization', `Bearer ${tokenB}`).expect(200);
  const body = res.body as { items: Array<{ id: string }> };
  expect(body.items.map((i) => i.id)).not.toContain(campaignOfA.id);
});

it('ID de relação alheia no body → 404', () =>
  http.post('/api/v1/sales-posts').set('Authorization', `Bearer ${tokenB}`)
    .send({ campaignId: campaignOfA.id, title: 'x', body: 'y' }).expect(404));

it('resposta não expõe campos sensíveis', async () => {
  const res = await http.get('/api/v1/me').set('Authorization', `Bearer ${tokenA}`).expect(200);
  expect(res.body).not.toHaveProperty('passwordHash');
  expect(JSON.stringify(res.body)).not.toMatch(/refreshToken|accessToken/);
});
```

Também dá para testar todas as rotas de uma vez: percorra as rotas registradas (via `DiscoveryService` + `MetadataScanner`) e verifique que toda rota sem `@Public()` responde 401 sem token. Assim, rota nova sem proteção quebra o teste automaticamente.

### Banco de teste
- Postgres dedicado (docker compose ou Testcontainers), com `DATABASE_URL` próprio. **Nunca** o banco de dev ou de produção.
- `globalSetup`: `prisma migrate deploy` + seed das tabelas de domínio.
- Limpeza entre testes: `TRUNCATE ... RESTART IDENTITY CASCADE` das tabelas de dados (não das de domínio), executado por um client de teste **separado**, porque o client da app bloqueia `deleteMany({})` pela safe-write, como deve ser.
- Dados únicos por teste (e-mails com `randomUUID`) evitam colisão.

## 7. Concorrência

```typescript
it('duas requests no último crédito: só uma passa', async () => {
  await factory.setUsage(userA.id, { used: 99, limit: 100 });
  const send = () => http.post(`/api/v1/campaigns/${c.id}/run-once`).set('Authorization', `Bearer ${tokenA}`);
  const results = await Promise.all([send(), send()]);
  expect(results.map((r) => r.status).sort()).toEqual([202, 402]);
});
```

Se esse teste oscila entre passar e falhar, é sinal de race condition real, e não de "teste instável". Corrija o código (update condicional atômico); não coloque retry no teste.

## 8. Convenções e CI

- **Nome do teste = regra de negócio em português**: `'recurso alheio → 404, sem avaliar plano'`. Quando quebra, a mensagem já diz o que se perdeu.
- Estrutura Arrange / Act / Assert, com um comportamento por teste.
- Tempo, IDs e aleatoriedade injetados (`CLOCK`) para os testes serem determinísticos.
- Sem snapshot para respostas de API de segurança: snapshot "aprova" campo novo vazado sem ninguém perceber. Faça asserts explícitos.
- Achado de segurança corrigido **sempre** ganha um teste de regressão com o cenário da exploração (ver `analise-falhas.md` §5).
- No CI: `tsc --noEmit` → `eslint --max-warnings 0` → `jest --ci --coverage` → `jest -c test/jest-e2e.config.ts --ci`. Qualquer falha bloqueia o merge.
