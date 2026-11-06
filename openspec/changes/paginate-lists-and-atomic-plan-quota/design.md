## Context

A quota mensal (`assertCanPublish`, `assertCanGenerateAffiliateLink`) é código de pagamento: estourar o limite do
plano por uma corrida é perda de receita (ou abuso), e qualquer correção aqui precisa de uma prova de concorrência
de verdade, não um teste sequencial disfarçado de concorrente.

## Decisões

### D1. Lock de linha do usuário dentro de uma transação, não Redis nem Serializable

Três mecanismos considerados para serializar "contar + criar" por usuário:

1. **`SELECT ... FOR UPDATE` na linha de `User` dentro de `$transaction`.** Trava só a linha daquele usuário — outros
   usuários não são afetados, nenhuma contenção global. Reaproveita uma tabela que já existe (`User`), sem precisar
   de um contador dedicado. É exatamente "lock na linha do usuário" como a issue #63 sugere.
2. **Lock Redis (`claimOnce` ou um `SET NX` dedicado).** Rejeitado pelo mesmo motivo do claim de dispatch (change
   `harden-automation-dispatch-claim-and-safety`, design.md D1): `RedisService.claimOnce` falha aberto — com Redis
   fora, duas chamadas concorrentes passariam as duas, que é exatamente a corrida que #63 quer fechar. Um lock Redis
   que falhasse fechado trocaria "Postgres indisponível" (que já derruba a aplicação inteira) por mais um ponto de
   falha (Redis indisponível bloqueando criação de post, quando Redis já é usado só pra fila/cache, não pra dado de
   negócio).
3. **Transação `Serializable` com retry em loop.** Resolveria a corrida sem lock explícito, mas exige um loop de
   retry em toda chamada (Postgres aborta uma das transações em conflito com um erro específico que o chamador tem
   que capturar e tentar de novo), e o conflito do Postgres sob `Serializable` não é escopado por usuário — sob
   carga, transações de usuários diferentes que leem/escrevem tabelas em comum (ex.: duas criações de post de
   usuários diferentes) podem colidir e forçar retries que nada têm a ver com a quota em si.

**Decisão: opção 1.** `PlanAccessService.withUserQuotaLock(userId, fn)` abre `this.prisma.$transaction(async (tx) =>
{ await tx.$queryRaw\`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE\`; return fn(tx); })`.
`assertCanPublish`/`assertCanGenerateAffiliateLink` ganham uma sobrecarga que aceita um `tx` opcional (Prisma
`TransactionClient`), usando `this.prisma` quando omitido (chamadas fora de um lock continuam funcionando sem
mudança de assinatura nos callers que só querem a checagem, sem criar nada atomicamente). O caller que cria o
recurso passa a envolver a checagem E a criação no mesmo `withUserQuotaLock`.

### D2. Status que contam para a quota mensal: SCHEDULED e SENT, só isso

A issue #63 pede no mínimo excluir `CANCELED`; a issue #69 (change `reconcile-campaign-scheduler-and-connection-
cascade`) pede excluir `FAILED` na mesma função. Juntando as duas: **conta só `SCHEDULED` e `SENT`** — `DRAFT` (
rascunho de campanha `SEMI_AUTOMATIC`, ainda não aprovado, pode nunca virar publicação real) e `CANCELED`/`FAILED`
(publicação que não aconteceu ou não chegou ao destino) ficam de fora. Efeito colateral aceito: um post que vira
`FAILED` depois de ter contado (quando ainda estava `SCHEDULED`) deixa de contar — a contagem é sempre um `count()`
ao vivo no momento da checagem, não um contador persistente, então isso é automático e não precisa de nenhum ajuste
retroativo.

### D3. `assertCanGenerateAffiliateLink` tem a mesma corrida — mesma solução

Confirmado ao ler `affiliate-links.service.ts:41-42`: `create` chama `assertCanGenerateAffiliateLink` e só depois
cria o `AffiliateLink`, sem transação entre as duas. Mesma correção: `withUserQuotaLock` em volta de checagem +
criação. Diferença: aqui não há "quais status contam" (links de afiliado não têm status — `affiliateLink.count`
já conta só linhas que existem).

### D4. Migration de índice escrita manualmente, sem Postgres neste sandbox

Não há Postgres real neste ambiente para rodar `prisma migrate dev` e deixar o Prisma gerar o SQL. A migration do
índice é escrita manualmente seguindo o padrão das migrations existentes em `prisma/migrations/` (nome de índice
`SalesPost_userId_createdAt_idx`, convenção do Prisma):

```sql
-- DropIndex
DROP INDEX "SalesPost_userId_idx";

-- CreateIndex
CREATE INDEX "SalesPost_userId_createdAt_idx" ON "SalesPost"("userId", "createdAt");
```

Pasta: `prisma/migrations/<timestamp posterior à última migration presente>_sales_post_user_created_at_index/
migration.sql`. Validação sem precisar de um banco rodando: `prisma validate` (sintaxe do schema) e `prisma format`;
`prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --script` SHALL
não mostrar diff depois de aplicado o SQL acima ao schema. `prisma migrate dev`/`migrate deploy` contra um Postgres
de verdade (CI, ou a máquina de quem implementa) fica para o agente `migrations` confirmar antes do merge — a
spec não assume que roda neste sandbox.

### D5. Teste de concorrência real exigido para #63

Um teste que mocka `$transaction` para "simular" duas chamadas sequenciais não prova nada sobre a corrida real (o
bug só existe por causa de duas conexões de banco de verdade competindo pela mesma linha). A tarefa correspondente
exige um teste e2e contra Postgres real: `N` chamadas `Promise.all` de `create` (sales post ou affiliate link) para
o mesmo usuário, com o plano do usuário configurado para um limite `L` e `L - 1` publicações já existentes no mês —
exatamente 1 das `N` chamadas (`N ≥ 2`) deve suceder, e as `N - 1` restantes devem falhar com o erro de limite
atingido (nunca um erro genérico/timeout de deadlock).

## Riscos

- `SELECT ... FOR UPDATE` em `User` serializa TODAS as operações que passam por `withUserQuotaLock` para o mesmo
  usuário (publicação de post E geração de link de afiliado competem pelo mesmo lock) — aceito: são operações
  rápidas (uma contagem e um insert), e os dois caminhos já competiam pelo volume de escrita na mesma linha de
  qualquer forma.
- Mudar o formato de resposta das quatro listas para `{ items, meta }` quebra qualquer consumidor que espere um
  array solto — por isso é fora de escopo adaptar o frontend nesta change; a rota muda primeiro, o frontend depois,
  como a própria issue pede.
