# SOLID e Reaproveitamento no NestJS

SOLID não é meta; é ferramenta para uma pergunta: **"quando isso mudar, quantos lugares eu mexo e o que pode quebrar?"** Aplique quando reduz esse número. Não crie interface para toda classe só porque "D" pede.

## Onde cada responsabilidade mora

> Em contextos com DDD tático, as camadas e a estrutura de pastas completas (domain / application / infrastructure / presentation) estão em `ddd.md`. A tabela abaixo continua valendo: "Service / Use case" = caso de uso na camada de aplicação; a regra de negócio em si mora no agregado.

| Camada | Faz | Não faz |
|---|---|---|
| Controller | Mapeia HTTP ↔ caso de uso; pega `@CurrentUser()`, DTO, params | Regra de negócio, Prisma, `if (role)` |
| Guard | Pode ou não pode entrar (auth, role, throttle) | Carregar dados de negócio pesados |
| Pipe | Valida/transforma entrada | Acessar banco (exceto casos bem justificados) |
| Interceptor | Transversal: audit log, métricas, serialização, timeout | Regra de negócio |
| Filter | Traduz erro → resposta | Decidir regra |
| Service / Use case | Regra de negócio, orquestração | Conhecer HTTP (`HttpException`, `req`, `res`) |
| Repository | Acesso a dados **com escopo** | Regra de negócio |
| Policy | Decisões de autorização com contexto do recurso | Persistir |

## S — Responsabilidade Única
Sinal de violação: service de 800 linhas com `create`, `publish`, `calculateMetrics`, `sendEmail`. Divida por **motivo de mudança**: `CampaignsService` (CRUD), `CampaignPublisher` (publicação), `CampaignMetricsService` (leitura agregada). Quem pede a mudança é diferente em cada um.

## O — Aberto/Fechado
Canais de publicação (Instagram, Telegram, WhatsApp...) são o caso clássico. Em vez de `switch (channel)` que cresce a cada canal:

```typescript
export interface ChannelPublisher {
  readonly channelCode: string; // bate com channel.code na tabela de domínio
  publish(post: PublishablePost, opts: { idempotencyKey: string }): Promise<string>;
}
export const CHANNEL_PUBLISHERS = Symbol('CHANNEL_PUBLISHERS');

@Injectable()
export class PublisherRegistry {
  private readonly map: Map<string, ChannelPublisher>;
  constructor(@Inject(CHANNEL_PUBLISHERS) publishers: ChannelPublisher[]) {
    this.map = new Map(publishers.map((p) => [p.channelCode, p]));
  }
  get(channelCode: string): ChannelPublisher {
    const p = this.map.get(channelCode);
    if (!p) throw new BusinessRuleError('CHANNEL_UNSUPPORTED', `Canal ${channelCode} não suportado`);
    return p;
  }
}

// módulo
providers: [
  TelegramPublisher, InstagramPublisher,
  { provide: CHANNEL_PUBLISHERS, useFactory: (...ps: ChannelPublisher[]) => ps,
    inject: [TelegramPublisher, InstagramPublisher] },
  PublisherRegistry,
],
```
Canal novo = linha na tabela `channel` + classe nova + uma linha no módulo. Nada existente muda. Desligar um canal = `isActive = false`, sem deploy. No boot, valide que todo canal ativo no banco tem publisher registrado.

## L — Substituição de Liskov
Toda implementação de `ChannelPublisher` deve honrar o contrato: retornar ID externo ou lançar erro. Um publisher que "retorna string vazia quando falha" quebra quem confia no contrato (e quebra idempotência). Contrato inclui erros e efeitos, não só tipos.

## I — Segregação de Interface
Não crie `IUserService` com 20 métodos que todo mundo depende. O job de dispatch precisa só de `assertCanPublish(userId)` → dependa de uma interface pequena `PlanAccessChecker`. Facilita mocks e deixa explícito o que cada consumidor usa.

## D — Inversão de Dependência
Dependa de abstração **nas fronteiras que mudam ou precisam de teste**: APIs externas (publishers, OAuth, e-mail, pagamento), relógio, gerador de IDs. Com Nest, use tokens:

```typescript
export const CLOCK = Symbol('CLOCK');
export interface Clock { now(): Date }
{ provide: CLOCK, useValue: { now: () => new Date() } }
```
Não precisa abstrair `PrismaService` por trás de interface genérica em todo lugar — o repositório já é a fronteira.

## Reaproveitamento: o que criar uma vez em `common/`

- **Decorators:** `@Public()`, `@Roles()`, `@CurrentUser()`, `@Audit()`, `@Trim()`, validadores (`@IsCpf()`).
- **Guards:** `JwtAuthGuard` global, `RolesGuard`, `UserThrottlerGuard`, `WebhookSignatureGuard`.
- **Filtro:** `AllExceptionsFilter` + hierarquia `DomainError`.
- **DTOs base:** `PageQueryDto`, `IdParamDto`, resposta paginada `Paginated<T>`.
- **Interceptors:** audit, timeout, `requestId`.
- **Services:** `CryptoService`, `Clock`.
- **Composição de decorators** para combinar padrões repetidos:
```typescript
export const AdminOnly = () => applyDecorators(Roles(Role.ADMIN), ApiBearerAuth(), ApiForbiddenResponse());
```

### Composição > herança
`BaseCrudService<T>` genérico parece reuso, mas acopla todos os recursos às mesmas regras e esconde onde está o ownership. Prefira pequenas peças compostas (repositório com escopo + policy + DTOs mapeados). Herança só para comportamento de framework (ex.: estender `AuthGuard`, `ThrottlerGuard`).

### Regra dos três
Duplicou duas vezes? Tolerável. Três vezes? Extraia. Extrair cedo demais cria abstração errada, que é mais cara de desfazer do que duplicação.

## Módulos
- Um módulo por contexto de negócio (`campaigns`, `affiliate-links`, `automation`), exportando só o necessário (services públicos), não repositórios internos.
- Evite `forwardRef` — dependência circular é sinal de fronteira errada; extraia a parte compartilhada ou use eventos (`@nestjs/event-emitter`).
- `@Global()` só para infraestrutura verdadeira (config, prisma, logger).

## Testes que valem ouro para segurança
- Para cada endpoint de recurso com dono: teste "usuário B tenta acessar/alterar/deletar recurso do usuário A → 404". Crie um helper reutilizável que roda isso para uma lista de rotas.
- Rota nova sem `@Public()` deve exigir token (teste e2e que percorre as rotas registradas).
- Job reprocessado não duplica efeito.
- DTO rejeita campo extra (`role`, `userId`).
