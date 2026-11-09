## Why

O compose rápido (#207, `POST /sales-posts/compose`) só cria rascunho. Publicar e agendar a partir dele (#208, sub-issue
de #174) traz os riscos clássicos de automação: duplicar post (clique duplo, retry de rede), inundar um canal e
estourar a cota do plano. Esta change protege a saída antes de existir qualquer envio vindo do composer.

Estado verificado do código (as dependências citadas na issue **ainda estão abertas e não implementadas**):

- `#67` (claim atômico), `#58` (retry seguro de publishers), `#63` (cota atômica e sem rascunho) e `#68` (intervalo
  mínimo por canal) estão `OPEN`. Hoje `PlanAccessService.assertCanPublish` conta **todo** `SalesPost` do mês, rascunho
  inclusive, sem trava (dois pedidos simultâneos passam com a última vaga); `approve()` não checa cota; não existe
  intervalo por canal (só `Campaign.intervalMinutes`); `enqueue` não tem `jobId` nem `delay`.
- Esta change entrega o **mínimo necessário dentro do composer** para cumprir os critérios da #208, sem fechar #63/#67/
  #68/#58 por completo (ver "Fora do escopo").

## What Changes

- `POST /sales-posts/compose` ganha `mode: 'draft' | 'publish' | 'schedule'` (padrão `draft`, igual ao #207),
  `scheduledAt` (obrigatório só em `schedule`) e `confirmDuplicate`. Em `publish`/`schedule` o header `Idempotency-Key`
  é obrigatório.
- `publish`/`schedule` criam o `SalesPost` **já como `SCHEDULED`** (nunca passam por rascunho, então não há rascunho
  órfão) e enfileiram o dispatch existente (`SalesPostDispatchQueueService` -> `SalesPostsService.dispatch`).
- **Trava por usuário** (`pg_advisory_xact_lock`) numa transação: sob a trava, idempotência, cota, dedupe e cadência são
  rechecadas e o post é criado. Dois compose simultâneos do mesmo usuário se serializam.
- **Cota**: `PlanAccessService.assertCanPublish(userId, db?)` aceita o cliente da transação e passa a **não contar
  rascunho** (`status != DRAFT`). `approve()` passa a chamar `assertCanPublish` (a cota é consumida ao sair de DRAFT).
- **Dedupe**: mesmo `affiliateLinkId` (= mesmo produto do usuário) no mesmo canal dentro de
  `COMPOSER_DEDUPE_WINDOW_HOURS` (padrão 24) -> 409 `DUPLICATE_POST` até o cliente reenviar com `confirmDuplicate: true`.
- **Cadência**: intervalo mínimo entre publicações do mesmo canal, `COMPOSER_MIN_CHANNEL_INTERVAL_MINUTES` (padrão 15,
  mínimo 1: sem opção de desligar). Conflito -> 429 `CADENCE_TOO_SOON` com `nextAvailableAt` (a próxima janela livre).
- **Idempotência**: `SalesPost.idempotencyKey` + `idempotencyHash`, único por `(userId, idempotencyKey)`. Mesma chave e
  mesmo corpo devolve o mesmo post (200, `replayed: true`); mesma chave com corpo diferente -> 422.
- **Fila retry-safe**: `enqueue(salesPostId, runAt?)` usa `jobId` determinístico `sales-post-dispatch-<id>` e `delay`
  para agendamento (vale também para `create`/`approve`).
- **Texto por alvo** (decisões (a) e (b) deixadas no PR #381, abaixo): nova coluna `SalesPostTarget.message` (nullable);
  `dispatch` envia `target.message ?? salesPost.message`.

## Decisões (pontos em aberto do PR #381)

- **(a) Assinatura por canal**: texto **por alvo**, gravado no `compose` (corpo renderizado + assinatura do destino).
  Rejeitada a alternativa "anexar a assinatura no `dispatch`": mudaria o texto de todos os posts já existentes
  (campanhas, post manual), deixaria a prévia divergir do que sai se a assinatura mudar entre prévia e envio, e
  exigiria `ContentModule` dentro do `AutomationModule`. Com texto por alvo, a prévia **é** o texto enviado e o fluxo
  antigo (coluna nula) não muda. Vale também para o modo `draft`: o `approve()` de um rascunho do composer passa a enviar
  a mesma coisa que a prévia mostrou (no #381 enviaria o texto sem assinatura).
- **(b) Atribuição `?t=`**: como cada alvo agora tem o próprio texto, **todo alvo** leva `?t=<SalesPostTarget.id>` no
  link (antes só valia para um único destino). `SalesPost.message` guarda o texto base com o link sem `?t=`.
- **Publicar sempre exige texto dentro do limite do canal**: em `publish`/`schedule`, texto acima do limite de qualquer
  alvo é 400 (nunca trunca em silêncio); em `draft` continua só aviso na prévia.
- **Cadência recusa em vez de reprogramar**: nunca movemos o horário que o usuário pediu sem ele saber; devolvemos
  `nextAvailableAt` e o cliente reenvia. Sem override (`confirmDuplicate` não afeta cadência).
- **Dedupe por link de afiliado**: produto = `AffiliateLink` do usuário (`marketplace` + URL exata). Variações da mesma URL
  (query string, curta vs longa) geram links diferentes e não são detectadas: normalização de URL fica para depois.
- **Limites de agendamento**: `scheduledAt` entre agora + 1 minuto e agora + 30 dias.
- **Uma publicação = um `SalesPost`** para a cota, independente do número de alvos (comportamento atual de
  `SalesPostsService.create`); o teto de 20 alvos e a cadência por canal limitam o volume. Decisão do dono se a cota deve
  contar por alvo.
- `SalesPostsService.create` **não** é reaproveitado: é não atômico, não grava `scheduledAt`/idempotência/texto por
  alvo. Reaproveitamos fila, `dispatch` (claim/retry por alvo `SCHEDULED`), transições de status e `PlanAccessService`.

## Impact

- Schema (expand-only, colunas nullable + índice único): `SalesPost.idempotencyKey`, `SalesPost.idempotencyHash`,
  `SalesPostTarget.message`. Migration `20261107030000_composer_publish`.
- Backend: `composer/` (service, controller, DTO, novo `publish-guard.service.ts`), `plan-access.service.ts`,
  `sales-posts.service.ts` (`approve`, `dispatch`), `sales-post-dispatch-queue.service.ts`, `automation.module.ts`
  (exporta a fila), `config/env.schema.ts` e `docs/ENVIRONMENT_VARIABLES.md` (2 variáveis, com padrão).
- Sem mudança de frontend.

## Fora do escopo

- `#67` claim atômico em `approve`/`reject`/`dispatch`, `#58` retry-safe dos publishers, cadência para post manual e
  campanhas (`#68`), cota atômica fora do composer (`SalesPostsService.create`, `runOnce`): seguem nas próprias issues.
- Publicar/agendar um rascunho já existente por id (hoje só `approve()`, sem agendamento, dedupe nem cadência).
- Cancelar um agendamento; reenfileirar jobs agendados se o Redis perder os dados (agendamento vive no delay do BullMQ).
- Modo manual para loja sem provider oficial.
