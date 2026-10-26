# Modelagem Relacional: Tabelas de Domínio no Lugar de Enum

## Índice
1. Por que evitar enum
2. Padrão: tabela de domínio com `code` como chave
3. Regras que viram dados (transições, planos, canais)
4. Validação de entrada sem `@IsEnum`
5. Código que depende de valores específicos
6. Cache
7. Integridade: `onDelete` e FKs
8. Quando enum ainda é aceitável

---

## 1. Por que evitar enum

`enum` no Prisma vira tipo nativo no Postgres. Isso traz vários custos de manutenção:
- **Todo valor novo exige migration e deploy.** Adicionar um canal, um status ou um plano vira tarefa de engenharia.
- **Remover ou renomear valores é doloroso** no Postgres (`ALTER TYPE` tem limitações e lock).
- **Não carrega metadados.** O valor não tem rótulo, ordem, cor, descrição, flag de ativo ou limite. Essas informações acabam espalhadas em `switch` no código, e cada `switch` é mais um lugar que esquece o valor novo.
- **Regra de negócio fica hardcoded.** Transições de status e limites de plano viram constantes no código, em vez de dados auditáveis.
- **Frontend e backend duplicam a lista**, e as duas cópias divergem.

Com uma tabela de domínio (lookup table), o valor vira uma linha. Metadados viram colunas. Regras viram tabelas de relação. E a integridade é garantida por chave estrangeira.

## 2. Padrão: tabela de domínio com `code` como chave

Use um `code` estável, em texto, como **chave primária**. O `code` nunca muda; o `label` muda à vontade.

```prisma
model CampaignStatus {
  code        String   @id              // 'DRAFT', 'ACTIVE' — estável, usado pelo código
  label       String                    // 'Rascunho', 'Ativa' — livre para mudar
  description String?
  sortOrder   Int      @default(0)
  isTerminal  Boolean  @default(false)
  isActive    Boolean  @default(true)   // desativar sem apagar (FKs históricas continuam válidas)
  campaigns   Campaign[]
  transitionsFrom CampaignStatusTransition[] @relation("from")
  transitionsTo   CampaignStatusTransition[] @relation("to")
  @@map("campaign_status")
}

model Campaign {
  id         String         @id @default(uuid())
  userId     String
  statusCode String         @default("DRAFT")
  status     CampaignStatus @relation(fields: [statusCode], references: [code], onDelete: Restrict, onUpdate: Restrict)
  // ...
  @@index([userId, statusCode])
}
```

Por que `code` como PK, e não `id Int`:
- Escritas continuam simples: `updateMany({ data: { statusCode: 'ACTIVE' } })` funciona, sem `connect` e sem precisar buscar o ID antes.
- Leitura humana no banco e nos logs (`statusCode = 'PAUSED'` diz mais que `statusId = 3`).
- A FK garante integridade exatamente como um enum garantiria: valor inexistente é rejeitado pelo banco.
- Os valores vêm por **seed versionado** (`prisma/seed.ts`, idempotente com `upsert`), então todo ambiente tem os mesmos códigos.

```typescript
// prisma/seed.ts (trecho)
const statuses = [
  { code: 'DRAFT',    label: 'Rascunho', sortOrder: 1 },
  { code: 'ACTIVE',   label: 'Ativa',    sortOrder: 2 },
  { code: 'PAUSED',   label: 'Pausada',  sortOrder: 3 },
  { code: 'ARCHIVED', label: 'Arquivada', sortOrder: 4, isTerminal: true },
];
for (const s of statuses) {
  await prisma.campaignStatus.upsert({ where: { code: s.code }, update: s, create: s });
}
```

## 3. Regras que viram dados

### Transições de status
```prisma
model CampaignStatusTransition {
  fromCode String
  toCode   String
  from     CampaignStatus @relation("from", fields: [fromCode], references: [code], onDelete: Restrict)
  to       CampaignStatus @relation("to",   fields: [toCode],   references: [code], onDelete: Restrict)
  requiredFeatureCode String?   // ex.: só planos com 'SCHEDULING' podem ativar
  @@id([fromCode, toCode])
}
```

```typescript
@Injectable()
export class CampaignPolicy {
  constructor(private readonly lookups: LookupCache) {}

  async assertCanTransition(fromCode: string, toCode: string) {
    const allowed = await this.lookups.campaignTransitions(); // Set<'FROM>TO'>, em cache
    if (!allowed.has(`${fromCode}>${toCode}`)) {
      throw new BusinessRuleError('INVALID_TRANSITION', `Transição ${fromCode} → ${toCode} não permitida`);
    }
  }
}
```

Mudar uma regra de transição vira mudança de dado (via seed/migration de dados revisada), e não mais caçar `if` pelo código.

### Planos e limites
Nada de `if (plan === 'PRO') limit = 100`. Modele assim:

```prisma
model Plan        { code String @id  label String  isActive Boolean @default(true)  features PlanFeature[] }
model Feature     { code String @id  label String  plans PlanFeature[] }       // 'POSTS_PER_MONTH', 'CHANNELS'
model PlanFeature {
  planCode    String
  featureCode String
  limitValue  Int?      // null = ilimitado; 0 = bloqueado
  plan    Plan    @relation(fields: [planCode],    references: [code], onDelete: Restrict)
  feature Feature @relation(fields: [featureCode], references: [code], onDelete: Restrict)
  @@id([planCode, featureCode])
}
```

O `PlanAccessChecker` lê essas tabelas. Criar um plano novo ou mudar um limite não exige deploy.

### Canais
```prisma
model Channel { code String @id  label String  isActive Boolean @default(true) }
```
O `PublisherRegistry` (ver `solid-reaproveitamento.md`) mapeia `channel.code` para a classe publicadora. No boot, valide que **todo canal ativo no banco tem publisher registrado**, e falhe se faltar. Desligar um canal com problema vira `isActive = false`, sem deploy.

## 4. Validação de entrada sem `@IsEnum`

No DTO, valide o formato. No service, valide a existência (a regra é de negócio: o código existe e está ativo?).

```typescript
export class CampaignFilterDto extends PageQueryDto {
  @IsOptional() @IsString() @Matches(/^[A-Z_]{2,40}$/)
  statusCode?: string;
}
```

```typescript
// no service/repositório, antes de usar:
await this.lookups.assertActive('campaignStatus', dto.statusCode); // 422 se não existir ou inativo
```

Se preferir validar no próprio DTO, crie um validador assíncrono **reutilizável** (exige `useContainer(app.select(AppModule), { fallbackOnErrors: true })` no `main.ts`):

```typescript
@ValidatorConstraint({ async: true })
@Injectable()
export class ExistsInLookupConstraint implements ValidatorConstraintInterface {
  constructor(private readonly lookups: LookupCache) {}
  validate(value: unknown, args: ValidationArguments) {
    const [table] = args.constraints as [LookupTable];
    return typeof value === 'string' && this.lookups.isActive(table, value);
  }
  defaultMessage(args: ValidationArguments) { return `${args.property} inválido`; }
}
export const ExistsInLookup = (table: LookupTable, opts?: ValidationOptions) =>
  (obj: object, prop: string) =>
    registerDecorator({ target: obj.constructor, propertyName: prop, options: opts, constraints: [table], validator: ExistsInLookupConstraint });
```

Mesmo com a validação no DTO, a **FK no banco** continua sendo a última linha de defesa. Trate o erro `P2003` (violação de FK) no filtro global como 422.

## 5. Código que depende de valores específicos

Algumas regras de código precisam saber de um valor específico (ex.: "ao arquivar, cancelar jobs pendentes"). Para esses casos, use **constantes com os códigos**, nunca enum de banco:

```typescript
export const CampaignStatusCode = {
  DRAFT: 'DRAFT', ACTIVE: 'ACTIVE', PAUSED: 'PAUSED', ARCHIVED: 'ARCHIVED',
} as const;
export type CampaignStatusCode = (typeof CampaignStatusCode)[keyof typeof CampaignStatusCode];
```

- Só entram na constante os códigos que o **código usa**. Valores puramente de dados (um novo status "EM_REVISAO" sem comportamento especial) não precisam estar ali.
- No boot, verifique que todos os códigos da constante existem no banco. Isso evita deploy com seed faltando.
- A tipagem forte fica no TypeScript, e a flexibilidade fica no banco.

## 6. Cache

Tabelas de domínio são pequenas e mudam raramente. Use um `LookupCache`: carrega tudo no boot, recarrega por TTL (ex.: 5 min) ou por invalidação explícita após a alteração. Com várias instâncias, use pub/sub no Redis para invalidar. Isso evita um `JOIN` ou uma query extra em cada request.

## 7. Integridade: `onDelete` e FKs

Pensar relacionalmente é decidir, **por relação**, o que acontece ao apagar a linha pai:

| Relação | `onDelete` | Por quê |
|---|---|---|
| Registro → tabela de domínio (status, canal, plano) | `Restrict` | Nunca apagar um código em uso; desativar com `isActive = false` |
| Filho que só existe com o pai e é do mesmo dono (post → campanha) | `Cascade` (ou soft delete) | Sem o pai, o filho não faz sentido |
| Histórico/auditoria (clique → link, audit log → usuário) | `Restrict` ou `SetNull` | Histórico não pode sumir junto |
| Recurso compartilhado entre donos | `Restrict` | Cascade apagaria dado de outra pessoa |

Revise cascatas com cuidado: um `Cascade` em cadeia pode transformar um delete pequeno num delete enorme (ver `escrita-segura.md`).

Outras regras de modelagem:
- Sempre FK real, nunca "coluna string que deveria bater com outra tabela".
- `@@unique` para as regras de unicidade do negócio (`@@unique([userId, name])`).
- `@@index` nas colunas de escopo (`userId`) combinadas com os filtros mais usados.
- Tabelas de junção (N:N) explícitas quando a relação tem atributos (`PlanFeature.limitValue`).

## 8. Quando enum ainda é aceitável

Enum TypeScript ou `@IsIn` (sem enum de banco) serve para valores que **nunca** serão dados de negócio e cuja mudança sempre exige código de qualquer forma. Exemplos: `sortDir: 'asc' | 'desc'` e o `sortBy` de uma allowlist de colunas. Para qualquer coisa que um produto, admin ou cliente possa querer adicionar, desligar ou rotular, use tabela.
