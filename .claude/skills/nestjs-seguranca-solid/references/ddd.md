# DDD (Domain-Driven Design) no NestJS

## Índice
1. Por que DDD aqui, e quando não usar
2. Estratégico: linguagem ubíqua e bounded contexts
3. Camadas e regra de dependência
4. Estrutura de pastas
5. Value Objects
6. Entidades e Agregados (com invariantes)
7. Repositórios: interface no domínio, Prisma na infraestrutura
8. Casos de uso (camada de aplicação)
9. Comandos vs. consultas (CQRS leve)
10. Eventos de domínio + Outbox
11. Anti-Corruption Layer (integrações externas)
12. Comunicação entre contextos
13. Como DDD se conecta com o resto desta skill
14. Testes
15. Documentação

---

## 1. Por que DDD aqui, e quando não usar

DDD põe as **regras de negócio no centro, em código puro**, sem framework, banco ou HTTP. Para segurança, isso significa:
- **Invariantes no agregado:** é impossível colocar uma campanha num estado inválido, venha a chamada de HTTP, de job ou de script.
- **Uma regra, um lugar:** o agregado é a única porta de mudança de estado (princípio "o cliente pede, o backend decide").
- **Domínio testável sem mocks:** a regra de negócio tem testes rápidos e completos.
- **Fronteiras claras:** um contexto não lê as tabelas de outro, e uma integração externa não vaza tipos para dentro.

**DDD estratégico** (linguagem ubíqua, bounded contexts, mapa de contextos): use **sempre**.

**DDD tático** (agregados, VOs, eventos): use em contextos com **regras de verdade**, como campanhas, publicação, planos/assinatura e afiliados. Em contextos que são CRUD puro (tabelas de lookup, preferências, cadastro simples), mantenha controller → service → repositório com escopo. DDD tático em CRUD só gera cerimônia, sem ganho.

## 2. Estratégico: linguagem ubíqua e bounded contexts

**Linguagem ubíqua:** o mesmo termo no código, no banco, no Swagger, nos docs e na conversa com o negócio. Se o negócio diz "disparo", o código não chama isso de `job`, `send` e `post` em lugares diferentes. Registre os termos em `docs/domain/glossary.md`.

**Bounded contexts** do projeto (exemplo):

| Contexto | Responsabilidade | Termos próprios |
|---|---|---|
| **Identity** | usuários, autenticação, sessões | Usuário, Sessão, Credencial |
| **Billing** | planos, assinatura, direitos (entitlements), consumo | Plano, Direito, Consumo |
| **Campaigns** | campanhas, posts de venda, agenda | Campanha, Post de venda, Agenda |
| **Publishing** | disparo para canais, conexões sociais | Disparo, Canal, Conexão |
| **Affiliates** | links de afiliado, cliques, métricas | Link, Clique |

O mesmo conceito pode ter modelos diferentes em contextos diferentes. "Usuário" em Identity tem e-mail e senha; em Campaigns é só um `OwnerId`. Isso é desejável: cada contexto carrega apenas o que precisa, inclusive em dados sensíveis.

Em NestJS, **cada bounded context é um módulo de topo** (`modules/campaigns`), que exporta apenas sua API de aplicação.

## 3. Camadas e regra de dependência

```
presentation (HTTP: controllers, DTOs, Swagger)   ─┐
infrastructure (Prisma, BullMQ, APIs externas)     ─┼──►  application (casos de uso, ports)  ──►  domain
                                                    ┘                                             (puro)
```

- **domain:** agregados, entidades, VOs, eventos, erros de domínio, interfaces de repositório. **Não importa** `@nestjs/*`, `@prisma/client`, `bullmq`, `class-validator`, `express` nem `node:crypto` para cifra.
- **application:** casos de uso que orquestram o domínio, além dos *ports* (interfaces) para o que vem de fora (relógio, direitos do plano, publicadores). Pode usar `@Injectable()` para DI. Não conhece HTTP nem Prisma.
- **infrastructure:** implementa os ports e os repositórios (Prisma, cripto, BullMQ, clientes HTTP).
- **presentation:** traduz HTTP ↔ comando/consulta. Contém DTOs, `ValidationPipe` e Swagger.

Faça a regra ser **obrigatória por lint**:
```javascript
// eslint.config.mjs (trecho)
{
  files: ['src/modules/*/domain/**/*.ts', 'src/shared/domain/**/*.ts'],
  rules: {
    'no-restricted-imports': ['error', { patterns: [
      { group: ['@nestjs/*', '@prisma/client', 'bullmq', 'class-validator', 'class-transformer', 'express'], message: 'Domínio é puro: sem framework/infra.' },
      { group: ['**/infrastructure/**', '**/application/**', '**/presentation/**'], message: 'Domínio não depende de camadas externas.' },
    ]}],
  },
},
{
  files: ['src/modules/*/application/**/*.ts'],
  rules: {
    'no-restricted-imports': ['error', { patterns: [
      { group: ['@prisma/client', 'bullmq', 'express', '**/infrastructure/**', '**/presentation/**'], message: 'Aplicação usa ports, não infraestrutura.' },
    ]}],
  },
},
{
  files: ['src/modules/*/**/*.ts'],
  rules: {
    'no-restricted-imports': ['error', { patterns: [
      { group: ['src/modules/*/domain/**', 'src/modules/*/infrastructure/**'], message: 'Outro contexto: use a API pública (index.ts) ou eventos.' },
    ]}],
  },
},
```
Para regras de dependência mais ricas, use `dependency-cruiser` no CI.

## 4. Estrutura de pastas

```
src/
├── shared/                          # shared kernel (pequeno e estável)
│   ├── domain/                      # AggregateRoot, DomainEvent, DomainError, Ids, Money, Clock
│   └── infrastructure/              # PrismaService, CryptoService, outbox, safe-write
└── modules/
    └── campaigns/                   # bounded context
        ├── domain/
        │   ├── campaign.aggregate.ts
        │   ├── sales-post.entity.ts
        │   ├── value-objects/       # campaign-name.vo.ts, schedule-slot.vo.ts
        │   ├── events/              # campaign-activated.event.ts
        │   ├── campaign.repository.ts   # interface + token
        │   └── campaign.errors.ts
        ├── application/
        │   ├── commands/            # activate-campaign.use-case.ts (+ .spec.ts)
        │   ├── queries/             # list-campaigns.query.ts
        │   └── ports/               # plan-entitlements.port.ts, transition-rules.port.ts
        ├── infrastructure/
        │   ├── persistence/         # prisma-campaign.repository.ts, campaign.mapper.ts, campaign-read.repository.ts
        │   └── integrations/        # adapters (ACL)
        ├── presentation/
        │   └── http/                # campaigns.controller.ts, dto/
        ├── campaigns.module.ts
        └── index.ts                 # API pública do contexto (o que outros podem importar)
```

## 5. Value Objects

Um VO é um valor imutável, validado na criação e comparado por valor. Ele elimina "string que pode ser qualquer coisa" do domínio: se existe um `Cpf`, ele é válido.

```typescript
// shared/domain/value-objects/cpf.vo.ts
export class Cpf {
  private constructor(private readonly digits: string) {}

  static create(raw: string): Cpf {
    const digits = raw.replace(/\D/g, '');
    if (!Cpf.isValid(digits)) throw new InvalidValueError('CPF', 'inválido');
    return new Cpf(digits);
  }

  /** Para reconstruir a partir do banco (já validado na escrita). */
  static restore(digits: string): Cpf { return new Cpf(digits); }

  get value(): string { return this.digits; }
  masked(): string { return `***.***.***-${this.digits.slice(-2)}`; }
  equals(other: Cpf): boolean { return other.digits === this.digits; }
  toJSON(): string { return this.masked(); }   // serialização acidental nunca vaza o valor
  toString(): string { return this.masked(); } // idem para log/template string

  private static isValid(d: string): boolean {
    if (!/^\d{11}$/.test(d) || /^(\d)\1{10}$/.test(d)) return false;
    const calc = (len: number): number => {
      let sum = 0;
      for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
      const r = (sum * 10) % 11;
      return r === 10 ? 0 : r;
    };
    return calc(9) === Number(d[9]) && calc(10) === Number(d[10]);
  }
}
```

Note o `toJSON`/`toString` mascarados: se alguém fizer `logger.info({ user })` ou `res.json(user)` por engano, sai a máscara. É defesa em profundidade, que vem de graça com o VO.

Outros VOs típicos: `Email` (normalizado, minúsculo), `Money` (centavos inteiros + moeda; nunca `number` com decimais), `CampaignName` (tamanho, trim), `ScheduleSlot`, `Url` (https, sem host privado, protegendo contra SSRF), e os **IDs** (`UserId`, `CampaignId`, via branded types de `tipagem-estrita.md` ou VOs).

**DTO e VO não competem:** o DTO valida **formato** na borda (400 rápido, documentado no Swagger); o VO garante a **invariante** no domínio, venha de onde vier. A presentation converte DTO → VO no mapeamento para o comando.

## 6. Entidades e Agregados

O **agregado** é um conjunto de objetos tratados como uma unidade de consistência, com uma **raiz** que é a única porta de entrada. Regras práticas:
- Mudanças de estado **só** por métodos da raiz, com nome da linguagem ubíqua (`activate`, `pause`, `addSalesPost`). Não existem setters públicos.
- A raiz protege as invariantes **dentro** do agregado.
- Referencie outros agregados **por ID**, nunca por objeto.
- Mantenha os agregados pequenos: uma transação altera um agregado.

```typescript
// shared/domain/aggregate-root.ts
export abstract class AggregateRoot<TId> {
  private domainEvents: DomainEvent[] = [];
  protected constructor(readonly id: TId, protected _version: number) {}
  get version(): number { return this._version; }
  protected record(event: DomainEvent): void { this.domainEvents.push(event); }
  pullEvents(): DomainEvent[] { const e = this.domainEvents; this.domainEvents = []; return e; }
}
```

```typescript
// modules/campaigns/domain/campaign.aggregate.ts
export interface CampaignProps {
  ownerId: UserId;
  name: CampaignName;
  channelCode: string;
  statusCode: string;
  salesPosts: SalesPost[];
  activatedAt: Date | null;
}

/** Regras de transição vêm da tabela de domínio (modelagem-relacional.md), passadas como dado puro. */
export interface TransitionRules { allows(from: string, to: string): boolean }
export interface Entitlements { allows(featureCode: string): boolean; limit(featureCode: string): number | null }

export class Campaign extends AggregateRoot<CampaignId> {
  private static readonly MAX_POSTS_FEATURE = 'POSTS_PER_CAMPAIGN';

  private constructor(id: CampaignId, version: number, private props: CampaignProps) { super(id, version); }

  static create(input: { id: CampaignId; ownerId: UserId; name: CampaignName; channelCode: string }, now: Date): Campaign {
    const c = new Campaign(input.id, 0, { ...input, statusCode: CampaignStatusCode.DRAFT, salesPosts: [], activatedAt: null });
    c.record(new CampaignCreated(input.id, input.ownerId, now));
    return c;
  }

  static restore(id: CampaignId, version: number, props: CampaignProps): Campaign {
    return new Campaign(id, version, props);
  }

  get ownerId(): UserId { return this.props.ownerId; }
  get statusCode(): string { return this.props.statusCode; }

  activate(rules: TransitionRules, entitlements: Entitlements, now: Date): void {
    this.transitionTo(CampaignStatusCode.ACTIVE, rules);
    if (!entitlements.allows('CAMPAIGNS_ACTIVE')) throw new PlanLimitExceededError('campanhas ativas');
    if (this.props.salesPosts.length === 0) throw new BusinessRuleError('CAMPAIGN_EMPTY', 'Campanha sem posts não pode ser ativada');
    this.props.activatedAt = now;
    this.record(new CampaignActivated(this.id, this.ownerId, now));
  }

  pause(rules: TransitionRules, now: Date): void {
    this.transitionTo(CampaignStatusCode.PAUSED, rules);
    this.record(new CampaignPaused(this.id, this.ownerId, now));
  }

  rename(name: CampaignName): void {
    if (this.props.statusCode === CampaignStatusCode.ARCHIVED) {
      throw new BusinessRuleError('CAMPAIGN_ARCHIVED', 'Campanha arquivada não pode ser alterada');
    }
    this.props.name = name;
  }

  addSalesPost(post: SalesPost, entitlements: Entitlements): void {
    const limit = entitlements.limit(Campaign.MAX_POSTS_FEATURE);
    if (limit !== null && this.props.salesPosts.length >= limit) throw new PlanLimitExceededError('posts por campanha');
    this.props.salesPosts.push(post);
  }

  private transitionTo(to: string, rules: TransitionRules): void {
    if (!rules.allows(this.props.statusCode, to)) {
      throw new BusinessRuleError('INVALID_TRANSITION', `Transição ${this.props.statusCode} → ${to} não permitida`);
    }
    this.props.statusCode = to;
  }

  /** Snapshot somente-leitura para o mapper de persistência. */
  toSnapshot(): Readonly<CampaignProps> & { id: CampaignId; version: number } {
    return { id: this.id, version: this.version, ...this.props, salesPosts: [...this.props.salesPosts] };
  }
}
```

Note:
- O domínio continua sem enum de banco: `statusCode` é um código, e as regras de transição chegam como **dado** (`TransitionRules`), carregado da tabela pela aplicação.
- O agregado não sabe quem é o usuário logado. **O escopo do dono é responsabilidade do repositório** (seção 7); o agregado só guarda `ownerId`.
- Invariantes **entre** agregados (ex.: "no máximo N campanhas ativas por usuário") não cabem num agregado só. Resolva com uma operação atômica no banco (contador com update condicional, `dados-prisma.md` §4) chamada pelo caso de uso, ou aceite consistência eventual via eventos, se o negócio permitir.

## 7. Repositórios: interface no domínio, Prisma na infraestrutura

Um repositório por **agregado** (não por tabela). A interface fica no domínio e fala a linguagem do domínio. **O escopo do dono faz parte da assinatura.**

```typescript
// modules/campaigns/domain/campaign.repository.ts
export interface CampaignRepository {
  findOwned(ownerId: UserId, id: CampaignId): Promise<Campaign | null>;
  save(campaign: Campaign): Promise<void>;          // insere ou atualiza, com escopo e lock otimista
  deleteOwned(ownerId: UserId, id: CampaignId): Promise<void>;
}
export const CAMPAIGN_REPOSITORY = Symbol('CAMPAIGN_REPOSITORY');
```

```typescript
// modules/campaigns/infrastructure/persistence/prisma-campaign.repository.ts
@Injectable()
export class PrismaCampaignRepository implements CampaignRepository {
  constructor(private readonly prisma: AppPrismaClient, private readonly outbox: OutboxWriter) {}

  async findOwned(ownerId: UserId, id: CampaignId): Promise<Campaign | null> {
    assertNonEmpty(ownerId, 'ownerId'); assertNonEmpty(id, 'id');
    const row = await this.prisma.campaign.findFirst({
      where: { id, userId: ownerId, deletedAt: null },
      include: { salesPosts: { where: { deletedAt: null } } },
    });
    return row ? CampaignMapper.toDomain(row) : null;
  }

  async save(campaign: Campaign): Promise<void> {
    const s = campaign.toSnapshot();
    const events = campaign.pullEvents();
    await this.prisma.$transaction(async (tx) => {
      if (s.version === 0) {
        await tx.campaign.create({ data: CampaignMapper.toCreate(s) });
      } else {
        const { count } = await tx.campaign.updateMany({
          where: { id: s.id, userId: s.ownerId, version: s.version },   // escopo + lock otimista
          data: { ...CampaignMapper.toUpdate(s), version: { increment: 1 } },
        });
        if (count === 0) throw new ConcurrencyError('Campaign', s.id);  // alterada por outro, ou não é do dono
      }
      await CampaignMapper.syncSalesPosts(tx, s);
      await this.outbox.write(tx, events);                              // mesma transação (seção 10)
    });
  }

  async deleteOwned(ownerId: UserId, id: CampaignId): Promise<void> {
    assertNonEmpty(ownerId, 'ownerId'); assertNonEmpty(id, 'id');
    const { count } = await this.prisma.campaign.updateMany({
      where: { id, userId: ownerId, deletedAt: null }, data: { deletedAt: new Date() },
    });
    if (count === 0) throw new NotFoundError('Campaign', id);
  }
}
```

- **Lock otimista** (coluna `version`): duas requests que carregam a mesma campanha e salvam não sobrescrevem uma à outra em silêncio. A segunda recebe `ConcurrencyError` (409 no filtro).
- **Mapper** é o único lugar que conhece os dois lados (Prisma ↔ domínio). É aqui que **a cifra acontece**: o domínio tem `Cpf`, e o mapper grava `cpfEncrypted` + `cpfHash` usando o `CryptoService` (`criptografia-dados-sensiveis.md`). O domínio não sabe que existe criptografia.
- O módulo liga a interface à implementação:
```typescript
providers: [{ provide: CAMPAIGN_REPOSITORY, useClass: PrismaCampaignRepository }]
```

## 8. Casos de uso (camada de aplicação)

Um caso de uso = uma intenção do usuário. Ele **orquestra**, mas **não decide** regra (quem decide é o domínio).

```typescript
// modules/campaigns/application/commands/activate-campaign.use-case.ts
export interface ActivateCampaignCommand { readonly userId: UserId; readonly campaignId: CampaignId }

@Injectable()
export class ActivateCampaignUseCase {
  constructor(
    @Inject(CAMPAIGN_REPOSITORY) private readonly campaigns: CampaignRepository,
    @Inject(TRANSITION_RULES) private readonly transitions: TransitionRulesPort,
    @Inject(PLAN_ENTITLEMENTS) private readonly entitlements: PlanEntitlementsPort,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(cmd: ActivateCampaignCommand): Promise<void> {
    const campaign = await this.campaigns.findOwned(cmd.userId, cmd.campaignId); // 1. escopo
    if (!campaign) throw new NotFoundError('Campaign', cmd.campaignId);          //    alheio = 404
    campaign.activate(                                                            // 2. regra no domínio
      await this.transitions.forCampaigns(),
      await this.entitlements.of(cmd.userId),
      this.clock.now(),
    );
    await this.campaigns.save(campaign);                                         // 3. persiste + eventos
  }
}
```

O controller fica trivial:
```typescript
@Post(':id/activate') @HttpCode(204)
@ApiOperation({ summary: 'Ativa uma campanha' }) @ApiOwnedResource('campanha') @ApiBusinessRule('INVALID_TRANSITION', 'CAMPAIGN_EMPTY') @ApiPlanLimit()
activate(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
  return this.activateCampaign.execute({ userId: user.userId, campaignId: id as CampaignId });
}
```

O **mesmo** caso de uso é chamado pelo processor de job, pelo CLI e pelo controller. Não há segunda implementação da regra.

## 9. Comandos vs. consultas (CQRS leve)

- **Comandos** (mudam estado) → caso de uso → agregado → repositório de escrita.
- **Consultas** (listagens, detalhes, métricas) → *query service* que lê direto com Prisma `select` e devolve **views** (DTOs de resposta). Carregar agregados inteiros só para listar é lento e desnecessário.

O lado de leitura **mantém todas as regras de segurança**: escopo do dono, paginação, filtros por allowlist com `AND` (`regras-negocio-backend.md` §4), `select` sem colunas cifradas e máscara. CQRS leve não exige banco separado nem event sourcing; é só separar as responsabilidades.

## 10. Eventos de domínio + Outbox

O agregado **registra** eventos (`CampaignActivated`); o repositório os grava numa tabela **outbox na mesma transação** do estado. Um relay publica depois.

Por que outbox: "salvar no banco e depois `queue.add`" falha no meio de duas formas. O banco salva e a fila não recebe, e o evento se perde. Ou a fila recebe e o banco faz rollback, e o evento fica fantasma. Com outbox, o estado e o evento ficam atômicos.

```prisma
model OutboxEvent {
  id          String    @id @db.Uuid
  type        String                 // 'campaigns.CampaignActivated'
  aggregateId String
  payload     Json                   // só IDs e dados não sensíveis
  occurredAt  DateTime
  publishedAt DateTime?
  attempts    Int       @default(0)
  @@index([publishedAt, occurredAt])
}
```

- **Relay** (repeatable job BullMQ, uma execução por vez): busca não publicados em lote, publica com `jobId = event.id` (dedupe) e marca `publishedAt` com update condicional.
- **Consumidores idempotentes** (`filas-jobs.md`): registram `eventId` processado com constraint única.
- **Payload de evento sem dado sensível**: só IDs. Quem precisar de mais busca no seu próprio contexto.
- Eventos são nomeados **no passado** e na linguagem do negócio. Eles também são o que alimenta o audit log.

## 11. Anti-Corruption Layer (integrações externas)

APIs de terceiros (Telegram, Instagram, marketplaces) têm modelos, erros e formatos próprios. A ACL **traduz** esses modelos para o domínio e impede que eles vazem para dentro:

```typescript
// application/ports/channel-publisher.port.ts (linguagem do domínio)
export interface ChannelPublisherPort {
  readonly channelCode: string;
  publish(post: PublishablePost, idempotencyKey: string): Promise<ExternalPostId>;
}

// infrastructure/integrations/telegram/telegram.adapter.ts
@Injectable()
export class TelegramAdapter implements ChannelPublisherPort {
  readonly channelCode = 'TELEGRAM';
  async publish(post: PublishablePost, idempotencyKey: string): Promise<ExternalPostId> {
    const res: unknown = await this.http.post(/* ... */);
    const parsed = TelegramSendResponse.safeParse(res);               // resposta externa = não confiável
    if (!parsed.success) throw new ExternalServiceError('TELEGRAM', 'resposta inesperada');
    if (!parsed.data.ok) throw this.translateError(parsed.data);      // erro deles → erro do domínio
    return parsed.data.result.message_id.toString() as ExternalPostId;
  }
}
```

Regras da ACL: a resposta externa entra como `unknown` e passa por validação; os erros são traduzidos (`TokenExpired` → `ConnectionNeedsReauthError`); os tokens são decifrados só aqui, no momento da chamada; timeouts e retries ficam explícitos. O domínio nunca vê `TelegramApiResponse`.

## 12. Comunicação entre contextos

- **Nunca** importe `domain/` ou `infrastructure/` de outro contexto, e **nunca** consulte as tabelas de outro contexto pelo Prisma. Isso acopla os modelos e espalha regras (o lint da seção 3 bloqueia).
- **Síncrono:** o contexto expõe uma **API pública** no `index.ts` (um caso de uso ou facade com tipos próprios). Ex.: Billing exporta `PlanEntitlementsFacade.of(userId)`, e Campaigns a consome através do seu port `PlanEntitlementsPort`, com um adapter.
- **Assíncrono:** via eventos de domínio (outbox). Ex.: `Identity.UserDeleted` → Campaigns arquiva as campanhas do usuário.
- Documente no **mapa de contextos** (`docs/domain/context-map.md`) quem é upstream/downstream, o tipo de relação (customer-supplier, ACL, published language) e os eventos trocados.

## 13. Como DDD se conecta com o resto desta skill

| Tema da skill | Onde fica no DDD |
|---|---|
| Ownership / escopo | Assinatura do repositório (`findOwned(ownerId, id)`) e `updateMany` com `userId` no `save` |
| "O cliente pede, o backend decide" | Comando com intenção → caso de uso → método do agregado. Não há setter público nem update genérico |
| Máquina de estados (tabela) | `TransitionRules` carregado pela aplicação e aplicado pelo agregado |
| Limites de plano | `Entitlements` (port para o contexto Billing); invariantes entre agregados via operação atômica |
| Validação | DTO (formato, borda) + VO (invariante, domínio) |
| Erros | `DomainError` no domínio; filtro global traduz para HTTP |
| Delete seguro | `deleteOwned` no repositório + safe-write na infraestrutura |
| Cripto | Mapper/infra cifra; domínio usa VOs (`Cpf`, `Email`) com `toJSON` mascarado |
| Jobs / idempotência | Eventos + outbox + consumidores idempotentes; processor chama o mesmo caso de uso |
| SOLID | Ports & adapters = DIP; um caso de uso por intenção = SRP; registry de adapters = OCP |
| Sem `any` | Domínio 100% tipado; ACL recebe `unknown` e valida |

## 14. Testes

- **Domínio:** testes puros, sem Nest e sem mocks. Rápidos e exaustivos para as invariantes.
```typescript
const rules: TransitionRules = { allows: (f, t) => new Set(['DRAFT>ACTIVE', 'ACTIVE>PAUSED']).has(`${f}>${t}`) };
const pro: Entitlements = { allows: () => true, limit: () => null };

it('CAMP-R05: campanha sem posts não ativa', () => {
  const c = Campaign.create({ id: cid(), ownerId: uid(), name: CampaignName.create('Teste'), channelCode: 'TELEGRAM' }, now);
  expect(() => c.activate(rules, pro, now)).toThrow(expect.objectContaining({ code: 'CAMPAIGN_EMPTY' }));
});

it('ativar registra CampaignActivated', () => {
  const c = campaignWithPost();
  c.activate(rules, pro, now);
  expect(c.pullEvents()).toEqual([expect.any(CampaignActivated)]);
});
```
- **VOs:** `test.each` com válidos e inválidos, além de `toJSON`/`toString` mascarados.
- **Casos de uso:** use um **repositório em memória** (fake tipado que implementa a interface, incluindo o escopo por `ownerId`) em vez de mocks. Os testes ficam legíveis e verificam comportamento, não chamadas.
```typescript
export class InMemoryCampaignRepository implements CampaignRepository {
  private readonly rows = new Map<CampaignId, Campaign>();
  async findOwned(ownerId: UserId, id: CampaignId) { const c = this.rows.get(id); return c && c.ownerId === ownerId ? c : null; }
  async save(c: Campaign) { this.rows.set(c.id, c); }
  async deleteOwned(ownerId: UserId, id: CampaignId) { if (!(await this.findOwned(ownerId, id))) throw new NotFoundError('Campaign', id); this.rows.delete(id); }
}
```
- **Repositório Prisma (integração, banco real):** roundtrip do mapper, escopo (dono errado → `null`), lock otimista (dois saves com a mesma versão → `ConcurrencyError`), outbox gravado na mesma transação e cifra (o valor não aparece em texto puro).
- **E2E:** continua igual (`testes-jest.md`): matriz de ownership, 401, 400 etc.

## 15. Documentação

Na documentação do projeto (`documentacao.md`):
- `docs/domain/glossary.md`: linguagem ubíqua (termo, definição, contexto, nome no código).
- `docs/domain/context-map.md`: contextos e relações, em Mermaid.
- No doc de cada módulo: **agregados e invariantes**, **eventos publicados e consumidos**, **ports e adapters** (template atualizado em `assets/templates/modulo.md`).
- ADR quando um contexto for dividido ou mesclado, ou quando um agregado mudar de fronteira.

```mermaid
flowchart LR
  Identity -- UserDeleted --> Campaigns
  Billing -- "PlanEntitlementsFacade (customer-supplier)" --> Campaigns
  Campaigns -- CampaignActivated --> Publishing
  Publishing -- "ACL" --> Telegram[(Telegram API)]
  Publishing -- "ACL" --> Instagram[(Instagram API)]
  Affiliates -- LinkClicked --> Analytics
```
