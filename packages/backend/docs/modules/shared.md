# shared

## Escrita escopada por dono (`owned-write.ts`)

`src/modules/shared/prisma/owned-write.ts` expõe `updateOwned` e `deleteOwned`: a forma padrão de atualizar/remover um recurso que pertence a um usuário.

### Regra

1. Toda escrita (update/delete) em recurso de dono usa `updateMany`/`deleteMany` com `{ id, userId }` no mesmo `where` — nunca `update`/`delete` por `id` isolado seguido de uma checagem de posse separada.
2. O resultado (`count`) é checado antes de considerar a operação bem-sucedida. `count !== 1` lança `NotFoundException` — o mesmo erro tanto para "não existe" quanto para "pertence a outro usuário" (não vaza existência).
3. Isso elimina a janela de corrida de um padrão check-then-act (`findFirst` → `update` por `id`): a checagem de posse e a escrita são a mesma operação atômica no banco.

### Uso

```typescript
await updateOwned(this.prisma.contentTemplate, {
  id,
  userId,
  data: dto,
  notFoundMessage: 'Template não encontrado', // opcional
});
// updateOwned não retorna o registro — refaça o findFirst({ where: { id, userId } })
// se o chamador precisa devolver o recurso atualizado.
```

```typescript
await deleteOwned(this.prisma.socialConnection, { id, userId });
```

### Quando NÃO usar

- Recurso sem conceito de dono (ex.: `categories`, taxonomia compartilhada) — segue como rota administrativa normal.
- Quando a escrita precisa fazer parte de um `$transaction([...])` por array: `updateOwned`/`deleteOwned` fazem `await` internamente, o que não é compatível com a forma array do `$transaction` (que espera promises não resolvidas). Nesse caso, chame `delegate.updateMany({ where: { id, userId }, data })` diretamente dentro do array, e cheque o `count` do resultado depois que a transação resolver — ver `SalesPostsService.approve`/`.reject` para o padrão.

### Módulos já migrados

`content-templates`, `social-connections` (automation), `sales-posts` (automation), `campaigns`.

### Testado em

`src/modules/shared/prisma/owned-write.spec.ts` — sucesso, recurso de outro dono, recurso inexistente, e duas escritas concorrentes pro mesmo recurso (confirma que a troca de dono entre elas não mistura o resultado).
