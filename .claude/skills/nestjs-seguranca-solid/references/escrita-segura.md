# Escrita Segura: Todo Delete e Update com `where`

## Índice
1. A regra
2. A armadilha do `undefined` no Prisma
3. Helpers de escrita com escopo
4. Extensão Prisma que bloqueia escrita perigosa
5. Delete em lote
6. Soft delete e hard delete
7. Cascatas
8. Raw SQL e banco

---

## 1. A regra

**Todo `delete`, `deleteMany`, `update`, `updateMany` e `upsert` precisa de um `where` que contenha:**
1. o identificador do alvo (`id`, `id in [...]` ou chave de negócio), **e**
2. o escopo do dono (`userId`/`tenantId`), para modelos que pertencem a alguém.

Sem exceção em código de request ou de job. Operações globais (manutenção, limpeza) ficam em scripts/jobs específicos, revisados, com audit e com um `where` explícito (ex.: `createdAt < now - 90d`).

Por quê: um delete sem escopo é o bug de maior impacto possível numa aplicação multi-tenant. Um erro apaga dados de **todos** os clientes de uma vez, e não tem volta sem backup.

## 2. A armadilha do `undefined` no Prisma

No Prisma, **um campo `undefined` no `where` é ignorado** (o filtro some); `null` é diferente e filtra por nulo. Então:

```typescript
// user.userId veio undefined por um bug (guard ausente, rota @Public() por engano, job sem payload)
await prisma.campaign.deleteMany({ where: { userId: user.userId } });
// vira: deleteMany({ where: {} })  →  APAGA TODAS AS CAMPANHAS DE TODOS OS USUÁRIOS
```

O mesmo vale para `updateMany`, `findMany` (vaza tudo) e `count`. O `id` também:

```typescript
await prisma.campaign.deleteMany({ where: { id: dto.id, userId } }); // dto.id undefined → apaga todas do usuário
```

Defesas, em camadas:
1. Tipos estritos (`userId: string`, nunca `string | undefined` chegando no repositório).
2. Assert explícito no repositório (seção 3).
3. Extensão Prisma que bloqueia no runtime (seção 4). É a rede de segurança para quando 1 e 2 falham.

## 3. Helpers de escrita com escopo

```typescript
// common/prisma/assert-scope.ts
export function assertNonEmpty(value: unknown, name: string): asserts value is string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`Escopo inválido: ${name} ausente`); // erro de programação → 500 + alerta
  }
}
```

```typescript
// no repositório
async deleteOwned(userId: string, id: string) {
  assertNonEmpty(userId, 'userId');
  assertNonEmpty(id, 'id');
  const { count } = await this.prisma.campaign.deleteMany({ where: { id, userId } });
  if (count === 0) throw new NotFoundError('Campaign', id);
  if (count > 1) throw new Error('deleteOwned afetou mais de 1 linha'); // nunca deveria acontecer
}
```

Padrões:
- Delete/update de um recurso usa `deleteMany`/`updateMany` com `{ id, userId }` e confere que `count === 1`. É atômico e não tem janela entre "buscar" e "apagar".
- `delete`/`update` (métodos únicos) exigem `where` único. Só use com chave composta que inclua o dono (`@@unique([id, userId])` → `where: { id_userId: { id, userId } }`) ou em Prisma ≥ 5 com `{ id, userId }`.
- **`upsert` também é escrita**: o `where` dele precisa incluir o dono, senão um usuário pode fazer "update" no registro de outro.
- Retorne `count` para o caller decidir; nunca ignore o resultado de uma escrita em lote.

## 4. Extensão Prisma que bloqueia escrita perigosa

Rede de segurança global: qualquer escrita em lote com `where` vazio, com valor `undefined` ou sem o campo de escopo **é bloqueada antes de chegar ao banco**.

```typescript
// common/prisma/safe-write.extension.ts
import { Prisma } from '@prisma/client';

const SCOPED_MODELS: Record<string, string> = {
  // modelo → campo de escopo obrigatório
  Campaign: 'userId',
  AffiliateLink: 'userId',
  SocialConnection: 'userId',
};

function hasUndefinedDeep(obj: unknown): boolean {
  if (obj === undefined) return true;
  if (obj === null || typeof obj !== 'object') return false;
  if (obj instanceof Date) return false;
  return Object.values(obj as Record<string, unknown>).some(hasUndefinedDeep);
}

function isEmptyWhere(where: unknown): boolean {
  return !where || (typeof where === 'object' && Object.keys(where as object).length === 0);
}

function hasScope(where: Record<string, unknown>, field: string): boolean {
  if (typeof where[field] === 'string' && where[field] !== '') return true;
  const and = where.AND;
  return Array.isArray(and) && and.some((w) => hasScope(w as Record<string, unknown>, field));
}

function guard(model: string | undefined, op: string, where: unknown) {
  if (isEmptyWhere(where)) throw new Error(`[safe-write] ${op} em ${model} sem where`);
  if (hasUndefinedDeep(where)) throw new Error(`[safe-write] ${op} em ${model} com valor undefined no where`);
  const scope = model ? SCOPED_MODELS[model] : undefined;
  if (scope && !hasScope(where as Record<string, unknown>, scope)) {
    throw new Error(`[safe-write] ${op} em ${model} sem escopo ${scope}`);
  }
}

export const safeWriteExtension = Prisma.defineExtension({
  name: 'safe-write',
  query: {
    $allModels: {
      async deleteMany({ model, args, query }) { guard(model, 'deleteMany', args.where); return query(args); },
      async updateMany({ model, args, query }) { guard(model, 'updateMany', args.where); return query(args); },
      async delete({ model, args, query })     { guard(model, 'delete', args.where);     return query(args); },
      async update({ model, args, query })     { guard(model, 'update', args.where);     return query(args); },
      async upsert({ model, args, query })     { guard(model, 'upsert', args.where);     return query(args); },
    },
  },
});
```

```typescript
// prisma.service.ts — exporte o client estendido e injete ESSE nos repositórios
export const createPrismaClient = () => new PrismaClient().$extends(safeWriteExtension);
export type AppPrismaClient = ReturnType<typeof createPrismaClient>;
```

- Escritas administrativas legítimas sem escopo (job de limpeza) usam um client separado, sem a extensão, injetado só naquele módulo. Isso torna a exceção explícita e fácil de encontrar na revisão.
- Vale estender a mesma guarda para `findMany`/`count` dos modelos com escopo, pois isso bloqueia vazamento em massa em leitura.
- Cubra a extensão com testes unitários (where vazio, `undefined` aninhado, `AND` com escopo, sem escopo).

## 5. Delete em lote

```typescript
export class BulkDeleteDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @IsUUID('4', { each: true })
  ids!: string[];
}

async bulkDeleteOwned(userId: string, ids: string[]) {
  assertNonEmpty(userId, 'userId');
  const { count } = await this.prisma.campaign.deleteMany({ where: { id: { in: ids }, userId } });
  return { requested: ids.length, deleted: count }; // IDs alheios simplesmente não contam
}
```

- `ArrayMinSize(1)`: um array vazio não chega na query.
- `ArrayMaxSize`: limita o impacto de um único request.
- Não informe **quais** IDs falharam: isso revelaria quais existem e são de outra pessoa.

## 6. Soft delete e hard delete

- Para dados de usuário, prefira **soft delete** (`deletedAt DateTime?`). "Apagar" vira `updateMany({ where: { id, userId, deletedAt: null }, data: { deletedAt: now } })`, o que é reversível e auditável.
- Toda leitura filtra `deletedAt: null`. Centralize isso no repositório (ou numa extensão), senão alguma query esquece.
- **Hard delete** (LGPD, retenção) roda em job dedicado, com `where` por prazo e dono, em lotes (`take` + loop), com audit log de quantas linhas saíram.
- Unicidade com soft delete: `@@unique([userId, name])` bloqueia recriar um item apagado. Use um índice único parcial (`WHERE deleted_at IS NULL`) via migration SQL.

## 7. Cascatas

Um delete "pequeno" pode apagar muito mais do que parece via `onDelete: Cascade`:
- Antes de um delete, pergunte: **quantas tabelas e linhas saem junto?** Mapeie as cascatas no schema.
- Cascata só entre dados do **mesmo dono** que não fazem sentido sozinhos.
- Histórico, auditoria, dados financeiros e tabelas de domínio: `Restrict`.
- Deletes que atravessam várias tabelas sem cascata: `prisma.$transaction([...])`, todos com escopo.
- Registre no audit log: quem, o quê, quantas linhas.

## 8. Raw SQL e banco

- `$executeRaw` de `DELETE`/`UPDATE` segue a mesma regra: `WHERE` com id + dono, template tag parametrizado, conferir linhas afetadas.
- Nunca `$executeRawUnsafe` com texto montado.
- O usuário do banco da aplicação **não** tem `TRUNCATE`, `DROP`, `ALTER` nem superuser. Migrations rodam com outro usuário.
- Backups automáticos com **restore testado** e point-in-time recovery. É a última defesa contra um delete errado.
