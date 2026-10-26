# Dados com Prisma

## 1. Repositório com escopo de dono (a correção estrutural para IDOR)

Auditar "50+ queries" a mão resolve hoje e quebra na próxima feature. Faça o escopo ser obrigatório pela assinatura:

```typescript
// campaigns/campaigns.repository.ts
@Injectable()
export class CampaignsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findOwned(userId: string, id: string) {
    return this.prisma.campaign.findFirst({ where: { id, userId }, select: campaignPublicSelect });
  }

  async getOwnedOrThrow(userId: string, id: string) {
    const c = await this.findOwned(userId, id);
    if (!c) throw new NotFoundError('Campaign', id);
    return c;
  }

  listOwned(userId: string, page: PageQuery) {
    return this.prisma.campaign.findMany({
      where: { userId }, take: page.take, skip: page.skip,
      orderBy: { createdAt: 'desc' }, select: campaignPublicSelect,
    });
  }

  async updateOwned(userId: string, id: string, data: Prisma.CampaignUpdateManyMutationInput) {
    const { count } = await this.prisma.campaign.updateMany({ where: { id, userId }, data });
    if (count === 0) throw new NotFoundError('Campaign', id);
  }

  async deleteOwned(userId: string, id: string) {
    const { count } = await this.prisma.campaign.deleteMany({ where: { id, userId } });
    if (count === 0) throw new NotFoundError('Campaign', id);
  }
}
```

O service injeta o repositório, **não** o `PrismaService`. Uma regra de lint/revisão simples: "`PrismaService` só é injetado em `*.repository.ts`". Isso transforma ownership de disciplina em estrutura.

Alternativas quando o projeto é grande:
- **Prisma Client Extension** que injeta `userId` no `where` a partir de um contexto por request (`AsyncLocalStorage` / `nestjs-cls`). Poderoso, mas "mágico": documente e teste bem.
- **Postgres Row-Level Security** com `SET app.user_id` por transação — defesa em profundidade no próprio banco.

> Delete/update: todo `where` com id + escopo, e cuidado com `undefined` (que o Prisma ignora e transforma em "todos"). Ver `escrita-segura.md`.
> Modelagem: tabelas de domínio no lugar de enum, `onDelete` por relação. Ver `modelagem-relacional.md`.

## 2. Nunca devolva a entidade crua

```typescript
export const userPublicSelect = {
  id: true, name: true, email: true, createdAt: true,
} satisfies Prisma.UserSelect;
```

Use `select` (allowlist) em vez de `omit`/deletar campos (denylist): campo novo sensível no schema não vaza por padrão. Alternativa: `ClassSerializerInterceptor` + `@Exclude()`, mas `select` é mais seguro e mais rápido.

## 3. Paginação obrigatória

`findMany` sem `take` em endpoint é DoS esperando para acontecer. DTO de paginação reutilizável:

```typescript
export class PageQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize = 20;
  get take() { return this.pageSize; }
  get skip() { return (this.page - 1) * this.pageSize; }
}
```

Ordenação dinâmica: allowlist de campos (`@IsIn(['createdAt', 'name'])`), nunca `orderBy: { [query.sort]: ... }` direto.

## 4. Transações e consistência

- Operação que checa e depois escreve (ex.: "tem crédito? então consome") → mesma transação, idealmente com update condicional:
```typescript
const { count } = await tx.usageCounter.updateMany({
  where: { userId, period, used: { lt: limit } },
  data: { used: { increment: 1 } },
});
if (count === 0) throw new PlanLimitExceededError('posts/mês');
```
  Isso é atômico; "ler, comparar em JS, gravar" tem race condition.
- Constraints únicas no schema são sua melhor defesa contra duplicidade (`@@unique([campaignId, slot])`). Trate `P2002` no filtro.

## 5. Raw queries

- `$queryRaw` com template tag (`` $queryRaw`... ${x}` ``) é parametrizado. **Seguro.**
- `$queryRawUnsafe(str)` ou `Prisma.raw(str)` com string montada = SQL injection. Só com valores de allowlist (ex.: nome de coluna validado), nunca input do usuário.
- `contains`/`startsWith` do Prisma escapam o valor, mas não limitam custo: `contains` sem índice em tabela grande é lento — limite tamanho do termo e use índice trigram se necessário.

## 6. Dados sensíveis em repouso

**Sempre cifrados ou hasheados.** Classificação, técnica por tipo de dado, `CryptoService`, blind index para busca, convenção `*Encrypted`/`*Hash` no schema e testes: ver `criptografia-dados-sensiveis.md`. Resumo: senha → argon2id; token/API key emitida pelo sistema → hash; tokens de terceiros, CPF, e-mail, telefone, dados bancários → AES-256-GCM (+ blind index quando precisa buscar). Views padrão nunca incluem colunas cifradas.
- Dados classificados como internos (IDs, status, URLs públicas de afiliado) não precisam de cifra; o controle é ACL + escopo. Mas a classificação é feita e registrada em `docs/data-classification.md`, nunca presumida.
- Soft delete (`deletedAt`) exige lembrar do filtro em toda query — mais um motivo para o repositório centralizado.
