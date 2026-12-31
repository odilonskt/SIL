# Campanhas (BR-CAMP)

Campanha = regra recorrente que escolhe uma oferta aprovada, monta o texto a partir de um template e gera um
`SalesPost` para **uma** conexão de canal, no modo de aprovação escolhido. Publicação em si (fila, retry, canais):
[SOCIAL_CHANNELS.md](SOCIAL_CHANNELS.md). Templates e texto: [CONTENT.md](CONTENT.md). Cota de publicações:
[SUBSCRIPTIONS_AND_PAYMENTS.md](SUBSCRIPTIONS_AND_PAYMENTS.md).

Código: `modules/campaigns/` (`campaigns.service.ts`, `queue/campaign-queue.service.ts`,
`queue/campaign-run.processor.ts`, `utils/score-offer.ts`). Modelos: `Campaign`, `CampaignProduct`
(`prisma/schema.prisma:556-592`). Testes: `modules/campaigns/campaigns.service.spec.ts` (abreviado **CS**).

Convenções de caminho, status e prioridade: [README.md](README.md).

## Regras críticas (forma completa)

### BR-CAMP-001 — Template e conexão da campanha pertencem ao usuário

- **Domínio:** Campanhas · **Tipo:** técnica (segurança) · **Status:** implementada · **Prioridade:** P0
- **Descrição:** ao criar uma campanha, o template e a conexão de canal informados precisam ser do próprio usuário.
- **Objetivo de negócio:** impedir que um usuário publique no canal de outro ou use o texto de outro.
- **Ator:** usuário autenticado (JWT).
- **Pré-condições:** template e conexão existem.
- **Validações obrigatórias:** `ContentTemplate.userId = user.id`; `SocialConnection.userId = user.id`; `userId`
  sempre do token, nunca do corpo.
- **Fluxo esperado:** `POST /campaigns` → busca template e conexão com `{ id, userId }` → cria a campanha em `DRAFT`.
- **Fluxos alternativos:** template ou conexão de outro usuário ou inexistente → **404** (não 403, para não revelar
  existência).
- **Resultado esperado:** campanha criada só com recursos próprios.
- **Restrições/exceções:** produtos **não** passam por checagem de dono, porque o catálogo é compartilhado (ver
  BR-CAMP-002).
- **Impacto no banco:** `Campaign` (FK para template, conexão e usuário, todas com `onDelete: Cascade`).
- **Impacto na API:** `POST /campaigns`, `PATCH /campaigns/:id`, `GET /campaigns[/:id]`, `DELETE /campaigns/:id`.
- **Evidência:** `campaigns.service.ts:58-59,504-522`; leituras e escritas escopadas em
  `campaigns.service.ts:89-113,491-502` (`updateOwned`, ver `openspec/specs/owned-resource-writes`).
- **Cenários de teste:** existentes CS:106 (template alheio), CS:121 (conexão alheia), CS:138 e CS:146 (leitura e
  escrita alheias). Faltam: `DELETE` de campanha alheia → 404; `PATCH` com `userId` no corpo é ignorado (400 por
  `forbidNonWhitelisted`).

### BR-CAMP-015 — Não publicar oferta sem link de afiliado

- **Domínio:** Campanhas · **Tipo:** comercial + técnica · **Status:** contraditória (código publica sem link) ·
  **Prioridade:** P0 · **Candidata a OpenSpec**
- **Descrição:** toda publicação de campanha precisa levar o link de afiliado rastreado do usuário; sem link, a
  oferta é pulada.
- **Objetivo de negócio:** um post sem link não gera clique nem comissão, só consome cota e polui o canal.
- **Ator:** sistema (execução agendada) ou usuário (`run-once`).
- **Pré-condições:** campanha `ACTIVE`, oferta escolhida.
- **Validações obrigatórias:** existe `AffiliateLink` do usuário para o produto; o template contém `{link}`.
- **Fluxo esperado:** escolhe a oferta → busca o link do usuário → monta `shortUrl?t=<targetId>` → renderiza.
- **Fluxos alternativos (como deveria ser):** sem link → pular a oferta e tentar a próxima; nenhuma oferta com link →
  nenhuma publicação e registro do motivo.
- **Comportamento atual:** sem `AffiliateLink`, `trackedLink = ''` (`campaigns.service.ts:240-242`) e
  `renderTemplate` **remove a linha** que contém `{link}` (`content/utils/render-template.ts:93-109`): o post sai
  sem link. Só o `run-once` exige `{link}` no template (`campaigns.service.ts:189-193`), não a existência do link.
- **Resultado esperado:** nenhum `SalesPost` de campanha sem URL de afiliado.
- **Restrições/exceções:** decisão humana: gerar o link na hora (consome cota de links) ou só pular.
- **Impacto no banco:** nenhum novo campo; leitura de `AffiliateLink`.
- **Impacto na API:** nenhum endpoint novo; muda o resultado de execuções e do `run-once` (404/422 quando nada é
  elegível).
- **Evidência:** `campaigns.service.ts:234-257`; backlog #125.
- **Cenários de teste (faltam todos):** produto sem link do usuário → oferta pulada; todas sem link → nenhum post e
  motivo registrado; com link → texto contém `?t=<targetId>`.

### BR-CAMP-028 — Campanha que não pode rodar é pausada pelo sistema (#69)

- **Regra:** num tick agendado, bloqueio que não passa sozinho (conta desativada, plano sem automação, canal
  desativado, nenhum produto aprovado) ou `MAX_CONSECUTIVE_FAILED_RUNS` (3) publicações seguidas `FAILED` mudam a
  campanha de `ACTIVE` para `PAUSED`, removem o agendamento do BullMQ, gravam `AuditLog` `CAMPAIGN_AUTO_PAUSED` e criam
  uma `Notification` ao dono. A pausa é idempotente (`updateMany` com `status: 'ACTIVE'`): duas execuções concorrentes
  geram um só aviso. Tick que sobra na fila de campanha já pausada termina como `SKIPPED` (`CAMPAIGN_NOT_ACTIVE`), sem
  retry. `FAILED` não consome a cota mensal (`QUOTA_FREE_SALES_POST_STATUSES`).
- **Fora desta regra:** execução manual (`run-once`) continua respondendo 403 e nunca pausa; o reconcile no boot recria
  o agendamento só de campanha `ACTIVE`.
- **Código:** `campaigns.service.ts` (`autoPause`, `pauseOnRepeatedFailure`); specs em `campaigns.service.spec.ts`.

### BR-CAMP-020 — Uma execução de campanha gera no máximo um post

- **Domínio:** Campanhas · **Tipo:** técnica (idempotência) · **Status:** parcial · **Prioridade:** P0 ·
  **Candidata a OpenSpec**
- **Descrição:** a mesma execução (retry do BullMQ ou job repetido) não pode criar dois `SalesPost` nem publicar duas
  vezes.
- **Objetivo de negócio:** evitar post duplicado no canal do usuário (spam, banimento de bot, cota consumida à toa).
- **Ator:** sistema (worker BullMQ).
- **Pré-condições:** execução com `jobId`.
- **Validações obrigatórias:** unique `SalesPost(campaignId, jobId)`.
- **Fluxo esperado:** cria o post com `jobId`; em retry, o `P2002` devolve o post existente (deduplicado) ou retoma o
  post ainda `SCHEDULED` com a mensagem já gravada.
- **Fluxos alternativos:** `run-once` manual grava `jobId = null`; no PostgreSQL `NULL` não colide em índice
  único, então dois cliques em "rodar agora" (ou manual + agendado no mesmo minuto) geram dois posts.
- **Resultado esperado:** 1 execução lógica = no máximo 1 post e 1 envio por alvo.
- **Restrições/exceções:** cada tick do agendador tem `jobId` novo, então a unique **não** impede repetir o mesmo
  produto em ticks seguidos (ver BR-CAMP-014).
- **Impacto no banco:** `SalesPost.@@unique([campaignId, jobId])` (`prisma/schema.prisma:643,654`).
- **Impacto na API:** `POST /campaigns/:id/run-once` precisaria de chave de idempotência ou trava por campanha.
- **Evidência:** `campaigns.service.ts:262-309`.
- **Cenários de teste:** existentes CS:268, CS:471, CS:497, CS:526, CS:536 (retry deduplicado e retomada). Faltam:
  dois `run-once` concorrentes → 1 post; `run-once` durante tick agendado → 1 post.

## Demais regras (forma compacta)

| ID | Nome | Status | Prior. | Regra / comportamento | Evidência | Testes |
|---|---|---|---|---|---|---|
| BR-CAMP-002 | Produtos da campanha existem | parcial | P2 | Todos os `productIds` precisam existir (404). Catálogo é compartilhado: sem checagem de dono nem de `APPROVED` na criação (só na execução) | `campaigns.service.ts:61-67`; `prisma/schema.prisma:102-105` | sem teste |
| BR-CAMP-003 | Validação de entrada | implementada | P2 | Nome não vazio; template/conexão UUID; `intervalMinutes` inteiro ≥ 5; `productIds` não vazio (UUID v4); `minPrice`/`maxPrice` > 0; `minDiscountPercent` 0-100; `minRating` 0-5; `approvalMode` enum. Não valida `minPrice ≤ maxPrice` | `dto/create-campaign.dto.ts:16-57` | sem teste |
| BR-CAMP-004 | Template, conexão e produtos são imutáveis após criar | implementada | P3 | `UpdateCampaignDto` não aceita esses campos | `dto/create-campaign.dto.ts:59-90` | sem teste |
| BR-CAMP-005 | Escopo por dono em toda leitura e escrita | implementada | P0 | `findFirst {id,userId}`, `updateOwned` | `campaigns.service.ts:89-113,491-502` | CS:138,146 |
| BR-CAMP-006 | Agendamento por intervalo | implementada | P1 | Scheduler BullMQ `campaign:<id>`, `every = intervalMinutes*60000`, 3 tentativas, backoff exponencial 5 s, guarda 50 jobs. Sem janela de horário, dias ou término (#127) | `queue/campaign-queue.service.ts:9-35` | sem teste |
| BR-CAMP-007 | Ciclo de vida (ativar/pausar) | parcial | P1 | Ativar: `assertRunnable` → `ACTIVE` → scheduler (exceto `MANUAL`). Pausar: `PAUSED` e remove scheduler. Qualquer status pode ir a `ACTIVE`; `FAILED` e `COMPLETED` existem no enum e nunca são gravados | `campaigns.service.ts:130-165`; `prisma/schema.prisma:820-826` | CS:200-243 (ativar); pausar sem teste |
| BR-CAMP-008 | Condições para rodar | implementada | P0 | Na ativação e em toda execução: usuário ativo; assinatura válida **e** `plan.automaticModeEnabled`; cota mensal (`assertCanPublish`); conexão ativa; ≥ 1 produto `APPROVED` | `campaigns.service.ts:388-413`; `shared/plan-access/plan-access.service.ts:61-83,172-198` | CS:201,208,215,225,235 |
| BR-CAMP-009 | Gate de plano por modo de aprovação | contraditória | P1 | Spec `adopt-reference-product-structure`: `SEMI_AUTOMATIC`/`MANUAL` em todo plano, `AUTOMATIC` barrado na criação, downgrade vira rascunho. Código: barra **todos** os modos sem `automaticModeEnabled` (FREE e STARTER no seed), só na ativação/execução, e no downgrade lança 403 | `campaigns.service.ts:394-397`; `prisma/seed.ts:31,44,57` | CS:208 |
| BR-CAMP-010 | Auto-pausa quando a campanha não pode mais rodar | ausente | P1 | Plano vencido ou conexão desativada: cada tick falha 3 vezes para sempre; campanha continua `ACTIVE` (#69) | `campaigns.service.ts:388-413` (só lança) | sem teste |
| BR-CAMP-011 | Reconciliar schedulers ao subir | ausente | P2 | Não há `onModuleInit` em campanhas; depende da persistência do Redis (#69, #84). Processor remove scheduler órfão se a campanha sumiu | `queue/campaign-run.processor.ts:23-29` | sem teste |
| BR-CAMP-012 | Filtros de oferta | implementada | P2 | Só `APPROVED`. Preço nulo conta 0 para `minPrice` e infinito para `maxPrice`; desconto = (original−preço)/original×100; nota = média de `Feedback.rating` (nulo = 0) | `campaigns.service.ts:415-485` | sem teste |
| BR-CAMP-013 | Escolha da oferta por pontuação | implementada | P2 | `desconto×0,5 + (nota×20)×0,3 + min(avaliações,50)×2×0,2`; pega a maior (determinístico). Decisão técnica não documentada antes | `utils/score-offer.ts:8-24`; `campaigns.service.ts:487-488` | sem teste |
| BR-CAMP-014 | Não repetir o mesmo produto | ausente | P1 | Mesmo produto de maior pontuação sai em todo tick (#125) | `utils/score-offer.ts:18-24` | sem teste |
| BR-CAMP-016 | Cupom válido quando o template usa cupom | implementada | P1 | Template com `{cupom}`/`{validade}`: ofertas sem cupom válido são puladas; nenhuma sobra → 404 | `campaigns.service.ts:196-228` | CS:326,334,369 |
| BR-CAMP-017 | Link rastreado por alvo | implementada | P1 | Reusa o `AffiliateLink` do usuário e monta `shortUrl?t=<targetId>` (UUID gerado antes do insert) | `campaigns.service.ts:234-242` | CS:593,614 |
| BR-CAMP-018 | Aviso "link de afiliado" | implementada | P1 | Toda campanha com link de afiliado do usuário leva o aviso, com ou sem cupom, mais a assinatura do canal e o limite (ver BR-PUB-010 e BR-PUB-011); o rascunho já mostra o texto final | `campaigns.service.ts` (`runOnce`); `content/publication-message.service.ts`; `content/utils/publication-message.ts`; `automation/sales-posts.service.ts` (`dispatch`) | `campaigns.service.spec.ts` (texto final) |
| BR-CAMP-019 | Modos de aprovação | implementada | P0 | `SEMI_AUTOMATIC`: post e alvo em `DRAFT` + `AuditLog`, nunca publica. `AUTOMATIC`: `SCHEDULED` → publica → `SENT`/`FAILED` em transação + `AuditLog`, sem retry automático do envio. `MANUAL`: sem scheduler, só `POST /campaigns/:id/run-once` (exige `ACTIVE`, senão 403) | `campaigns.service.ts:142-146,183-185,259-386` | CS:252,383,403,423,546,636 |
| BR-CAMP-021 | Excluir template ou conexão preserva campanhas e histórico | contraditória | P1 | Hoje `onDelete: Cascade` em template, conexão e usuário; alvos de post caem junto com a conexão (#70) | `prisma/schema.prisma:571-573,668`; `automation/social-connections.service.ts:76-84` | sem teste |
| BR-CAMP-022 | TikTok Shop não é alvo de campanha | ausente | P2 | Doc anterior proíbe; `create` não checa a plataforma da conexão | `campaigns.service.ts:57-87` | sem teste |
| BR-CAMP-023 | Plano na criação | ausente | P3 | Nenhuma checagem de plano ao criar; só ao ativar/rodar. Limite de campanhas ativas por plano não existe (#131) | `campaigns.service.ts:57-87` | sem teste |
| BR-CAMP-024 | Bot pronto visível só a quem o plano e a conta liberam | implementada | P1 | Ativo, do catálogo ou do próprio usuário, `minTier` <= tier do plano; fora disso 404 (#578) | `modules/bot-templates/application/bot-templates.service.ts`, `bot-templates/domain/bot-template-policy.ts` | sim |
| BR-CAMP-025 | Teto de bots prontos ativos por plano | implementada | P1 | `Plan.maxActiveBots` (default 0 = nenhum); conta campanhas de bot em ACTIVE ou DRAFT, sob trava por usuário (#578); ativar um rascunho exige vaga entre os ACTIVE. Valores por plano: decisão do dono | `plan-access.service.ts` (`assertCanActivateBot`) | sim |
| BR-CAMP-026 | Ativar bot só aperta o modelo | implementada | P1 | Intervalo, preço mínimo, desconto e nota só sobem; preço máximo só desce; frouxo = 400 (#578) | `bot-templates/domain/bot-template-policy.ts` | sim |
| BR-CAMP-027 | Ativar bot cria campanha normal | implementada | P1 | Transação: ContentTemplate (fora de `maxContentTemplates`) + Campaign DRAFT com até 200 produtos APPROVED das categorias; sem produto = 422; conexão alheia = 404 (#578) | `modules/bot-templates/application/bot-templates.service.ts` | sim |

Regras que pedem mudança de comportamento (Candidatas a OpenSpec): ver a lista no
[BUSINESS_RULES_CATALOG.md](BUSINESS_RULES_CATALOG.md#candidatas-a-openspec).

## Inconsistências

- **Cota conta rascunho:** o doc anterior diz "cota atômica e não conta rascunho"; o código conta todos os
  `SalesPost` do mês, inclusive `DRAFT`, e não é atômico (BR-PAY-006). Com intervalo de 5 min, `SEMI_AUTOMATIC` gera
  288 rascunhos por dia e esgota a cota de qualquer plano em poucos dias.
- **Aprovar rascunho** não revalida plano, cota nem acesso à automação; só usuário e conexões ativos
  (`automation/sales-posts.service.ts:136-176`). Ver BR-PUB-004.
- **Gate de modo** contradiz a spec (BR-CAMP-009).

## Riscos de negócio

1. Spam involuntário: mesmo produto a cada 5 min no mesmo canal (BR-CAMP-014) pode levar a banimento do bot ou
   denúncia do grupo.
2. Post sem link (BR-CAMP-015): consome cota e não gera clique.
3. Duplo post por `run-once` (BR-CAMP-020).
4. Campanha "zumbi" após vencimento do plano (BR-CAMP-010): fila e logs crescem, usuário não é avisado.
5. Exclusão em cascata apaga histórico sem aviso (BR-CAMP-021).

## Dúvidas para decisão humana

- `MANUAL` e `SEMI_AUTOMATIC` ficam liberados em FREE/STARTER, como diz a spec? (hoje bloqueados)
- Rascunho consome cota de publicação?
- Janela de não repetição (por produto, por campanha/canal: quantas horas ou dias?) e intervalo mínimo por plano.
- No vencimento ou downgrade: pausar, converter em rascunho ou só avisar?
- Produto sem link do usuário: pular (recomendado tecnicamente) ou gerar o link na hora?
- Quantas campanhas ativas por plano?
