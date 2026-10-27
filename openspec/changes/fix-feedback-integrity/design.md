# Design

## Context

Hoje a regra "uma review por usuário por produto" vive só em `FeedbackService.create` (`findFirst` + `create`), e
`update` grava o DTO inteiro, que inclui `productId`. A correção tem um passo de dados (duplicatas já existentes) e
duas decisões de comportamento.

## Decisions

- **`@@unique([userId, productId])` + `create` com captura de `P2002`, não `upsert`.** O pedido sugeria `upsert`.
  Alternativas:
  - `upsert` por `userId_productId`: elimina a corrida, mas faz o segundo `POST /feedback` (hoje 403 com mensagem
    clara) virar 200 que sobrescreve `rating` e `comment` da review existente. Um duplo clique ou um cliente com retry
    apagaria o texto original sem aviso, e o contrato da API mudaria.
  - `create` + `P2002` → 403 (escolhida): mantém o contrato e a mensagem; a restrição do banco é a única fonte da
    verdade. O `findFirst` anterior pode sair (a restrição o torna redundante); o teste existente "impede um segundo
    feedback do mesmo usuário pro mesmo produto" passa a simular o `P2002` em vez do `findFirst`.
  A garantia contra corrida é idêntica nas duas. Se o dono do produto preferir "salvar de novo = editar", troca-se só
  o corpo do `create`; a restrição e a migration não mudam.
- **`UpdateFeedbackDto` por `PickType`.** `PartialType(PickType(CreateFeedbackDto, ['rating', 'comment'] as const))`
  (ambos de `@nestjs/mapped-types`, já usado). O `ValidationPipe` global tem `whitelist` e `forbidNonWhitelisted`, então
  `productId` no corpo dá 400 sem código extra. `FeedbackService.update` ainda monta `data` com `rating` e `comment`
  explicitamente: se alguém afrouxar o DTO no futuro, o serviço não volta a aceitar `productId`.
- **Helper de violação de unicidade em `shared/prisma/`.** `campaigns/campaigns.service.ts` já tem a função local
  `isUniqueConstraintViolation` (checa `code === 'P2002'`). Regra do repo: não duplicar. Mover para um arquivo em
  `shared/prisma/` e importar nos dois serviços (mudança de uma linha em `campaigns`; conflito trivial com
  `fix-cross-user-data-exposure`, que também edita esse arquivo).
- **404 e não 403 para produto não aprovado.** Igual a produto inexistente, para não permitir enumerar produtos
  pendentes por tentativa de review (mesma política de `findApprovedSummary` e de `findOne`).

## Migration e duplicatas existentes

Antes de criar o índice único, o banco pode já conter pares (`userId`, `productId`) repetidos (justamente o que o
`PATCH` com `productId` produzia). `CREATE UNIQUE INDEX` falharia com eles. Opções:

1. Falhar a migration e deixar para um humano (seguro, mas trava o deploy sem dizer o que fazer).
2. Apagar o excedente dentro da migration, mantendo a review **mais antiga** de cada par (escolhida).
3. Manter a mais recente (rejeitada: a review editada/movida por `PATCH` tem `updatedAt` recente, então "mais recente"
   tende a preservar justamente a manipulada).

Não há como saber, só pelos dados, qual das duplicatas é a legítima; "mais antiga" é a regra mais defensável (é a que o
`create` teria aceito primeiro). Por isso a migration é precedida de uma verificação e de um backup:

```sql
-- Verificação prévia (somente leitura): pares duplicados e quantas linhas sobram para apagar
SELECT "userId", "productId", COUNT(*) AS total
FROM "Feedback" GROUP BY "userId", "productId" HAVING COUNT(*) > 1;
```

Corpo da migration (ordem importa; um passo destrutivo seguido do índice):

```sql
DELETE FROM "Feedback" f
USING (
  SELECT id, ROW_NUMBER() OVER (
    PARTITION BY "userId", "productId" ORDER BY "createdAt" ASC, id ASC
  ) AS rn
  FROM "Feedback"
) d
WHERE f.id = d.id AND d.rn > 1;

CREATE UNIQUE INDEX "Feedback_userId_productId_key" ON "Feedback"("userId", "productId");
```

Efeitos a registrar: `FeedbackLike` das reviews apagadas some junto (`onDelete: Cascade`); não há tabela de histórico
(criar uma tabela de backup dentro de uma migration faria o Prisma enxergá-la como drift no próximo `migrate dev`),
então o backup é um `pg_dump` da tabela `Feedback` e `FeedbackLike` feito antes do deploy. Se a verificação prévia
devolver zero linhas (provável em ambiente pequeno), a migration não apaga nada. Aplicar sempre com
`prisma migrate deploy`; nunca `migrate reset`, nunca editar nem apagar migrations anteriores.

## Risks / Trade-offs

- [Apagar reviews na migration] → verificação e backup obrigatórios (tarefa 4); critério "mais antiga" documentado.
- [O índice único `(userId, productId)` torna redundante o `@@index([userId])`] → mantido, para a migration ser mínima.
- [Clientes que enviavam `productId` no `PATCH` passam a receber 400] → o frontend não envia (conferido); integrações
  diretas precisam parar de enviar.
- [Outra change aplicada antes mudar o `include` do `create`/`update`] → rebasear; os cenários desta change não dependem
  da forma da resposta.
