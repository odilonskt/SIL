## Why

A regra do produto diz uma avaliação (feedback) por usuário por produto, e a regra do repo proíbe reviews falsos.
Hoje ela só existe como uma checagem em código, com três brechas confirmadas:

- **`PATCH /feedback/:id` permite mudar o produto da review.** `UpdateFeedbackDto` é
  `PartialType(CreateFeedbackDto)` (`feedback/dto/update-feedback.dto.ts`, linha 5), então herda `productId`
  (`@IsUUID`). `FeedbackService.update` faz `data: updateFeedbackDto` (linha 174) sem filtrar. Um usuário cria uma
  review legítima em A, edita `productId` para B, cria outra em A, e repete: acumula várias reviews no mesmo
  produto, contornando a checagem do `create`, e consegue mover uma review para um produto que nunca avaliou.
- **Sem restrição no banco.** `model Feedback` (`prisma/schema.prisma`, linhas 100-114) tem só `@@index([userId])` e
  `@@index([productId])`. O `create` faz `findFirst` e depois `create` (linhas 21-39): duas requisições
  concorrentes passam as duas pela checagem e gravam duas reviews.
- **`create` aceita produto que não é público.** O `create` só confere que o produto existe (`select: { id: true }`):
  produto `PENDING`, `REJECTED` ou `ARCHIVED` recebe review, o que deixa um usuário avaliar (e inflar a média de)
  um produto antes da aprovação, e combina com o vazamento de feedback de produto pendente tratado em
  `fix-cross-user-data-exposure`.

Quem sente: compradores que leem a nota média e os produtos avaliados de forma falsa; o dono da plataforma (a regra
de reviews falsos é regra do repo).

## What Changes

- Migration nova: remove duplicatas existentes (mantém a review mais antiga de cada par usuário-produto) e cria
  `@@unique([userId, productId])` em `Feedback` (índice `Feedback_userId_productId_key`). Verificação e backup
  obrigatórios antes (ver `design.md`).
- `FeedbackService.create` passa a depender da restrição única: um `create` simples cujo erro `P2002` vira o mesmo
  `ForbiddenException('Você já deu feedback para este produto')` de hoje. Corrida entre duas requisições passa a
  gravar uma só.
- `create` só aceita produto `APPROVED`; outro status responde 404 `Produto não encontrado` (igual a inexistente).
- `UpdateFeedbackDto` só aceita `rating` e `comment` (ambos opcionais); `productId` (ou qualquer outro campo) no
  `PATCH` responde 400 pelo `ValidationPipe` global. `FeedbackService.update` monta `data` só com esses dois
  campos (defesa em profundidade).
- Fora de escopo: tornar reviews dependentes de compra verificada (não há dado de compra); detectar contas falsas ou
  reviews coordenadas; curtidas (`FeedbackLike` já tem `@@unique([userId, feedbackId])`); mudar o formato das
  respostas (é da change `fix-cross-user-data-exposure`); mover `update` para o helper `updateOwned` (a checagem de
  dono não tem janela explorável aqui, porque o dono de uma review não muda).

**Correção ao pedido original**: o pedido citava "`@@unique` + upsert". A change usa `@@unique` + `create` com
captura do `P2002` em vez de `upsert`, porque o `upsert` transformaria um segundo `POST /feedback` (hoje 403) em um
200 que **sobrescreve** a review existente, mudando o contrato e permitindo apagar o texto da review por um clique
duplo. A garantia contra corrida é a mesma (a restrição do banco). Racional completo em `design.md`; se o produto
preferir o `upsert`, a mudança é local ao serviço e a restrição única continua igual.

## Capabilities

### New Capabilities
- `feedback-integrity`: uma review por usuário por produto, imutável quanto ao produto, só em produto aprovado.

### Modified Capabilities
<!-- nenhuma em `openspec/specs/` -->

## Impact

- **Backend**: `feedback/dto/update-feedback.dto.ts`, `feedback/feedback.service.ts` (`create`, `update`),
  `shared/prisma/` (helper compartilhado de violação de unicidade, hoje duplicado como função local em
  `campaigns/campaigns.service.ts`), `prisma/schema.prisma`.
- **Banco**: migration nova (timestamp posterior à última presente ao aplicar, nome sugerido
  `feedback_unique_user_product`). Passo destrutivo (apaga duplicatas). `prisma migrate deploy`; nunca
  `migrate reset`. Curtidas das reviews apagadas somem junto (`onDelete: Cascade`).
- **API**: `PATCH /feedback/:id` com `productId` deixa de ser aceito (400); `POST /feedback` para produto não aprovado
  passa de 201 para 404.
- Sem env nova. Frontend: sem mudança (conferido: `components/feedback/feedback-form-dialog.tsx` já envia só `rating` e
  `comment` no `PATCH` e desabilita o seletor de produto ao editar).
- Coordenação: `fix-cross-user-data-exposure` edita o `include` das respostas de `create` e `update` no mesmo arquivo
  (aplicar uma change por vez e rebasear).
