# Canais e publicação (BR-CHAN, BR-PUB)

Dois prefixos neste arquivo: **BR-CHAN** (conectar um canal, credencial, bots) e **BR-PUB** (ciclo de vida do
`SalesPost`, fila, retry e deduplicação). Campanhas que geram posts: [CAMPAIGNS.md](CAMPAIGNS.md). Configuração dos
bots: [../TELEGRAM_DISCORD_SETUP.md](../TELEGRAM_DISCORD_SETUP.md). Contrato do ciclo de vida:
`openspec/specs/sales-post-lifecycle/spec.md`.

Código: `modules/automation/` (`sales-posts.service.ts`, `sales-post-transitions.ts`, `publishers/*`,
`queue/sales-post-dispatch-*.ts`, `social-connections.*`, `guards/plan-feature.guard.ts`),
`modules/social-connections/` (segundo módulo, ver BR-CHAN-002), `modules/telegram-bot/`, `modules/discord-bot/`.
Modelos: `SocialConnection`, `SalesPost`, `SalesPostTarget`, `TelegramLinkCode`, `DiscordLinkCode`
(`prisma/schema.prisma:216-257,618-673`).

## Quais canais publicam de verdade

Critério: só é "publicação automática comprovada" o canal com chamada HTTP real à API oficial, publisher registrado,
teste de contrato e sem pré-condição da API que o fluxo do SIL deixe de cumprir. Todos os testes simulam o `fetch`;
nenhum chama a API real. Nenhuma chamada tem timeout (`publishers/publisher-errors.ts:40-46`).

| Canal | Chamada (endpoint oficial) | Limites e lacunas | Teste | Classificação |
|---|---|---|---|---|
| Telegram | `telegram.publisher.ts:69` → `api.telegram.org/bot{token}/sendMessage\|sendPhoto` | Escapa HTML; confirma `ok` e `message_id`; não checa 4096/1024 caracteres antes de enviar, mas o 400 de legenda longa (foto acima de 1024) vira erro claro, sem retry | `telegram.publisher.spec.ts:16,37,73` | **Comprovada** |
| Discord | `discord.publisher.ts:43` → `webhookUrl` da credencial | Texto em embed (menções não pingam), sem `allowed_mentions`; **URL não validada (SSRF)** | `discord.publisher.spec.ts:4,125`; `test/sales-post-retry.e2e-spec.ts:67,198` | **Comprovada** (com risco de SSRF) |
| WhatsApp | `whatsapp.publisher.ts:31-32` → Graph `/{phoneNumberId}/messages` | Um destinatário `to`; texto livre sem template (a API oficial só entrega fora de template dentro da janela de 24 h, a confirmar); sem grupos | `whatsapp.publisher.spec.ts:4` | Parcial, não verificada |
| WhatsApp (envio assistido) | Nenhuma: `whatsapp-assisted.publisher.ts` devolve `success` + `assisted` sem I/O; o destino fica `ASSISTED` e o dono envia pelo `wa.me` | O link só leva texto (sem imagem); "enviado" é declaração do dono (BR-CHAN-014); ver [../WHATSAPP_LIMITES.md](../WHATSAPP_LIMITES.md) | `whatsapp-assisted.publisher.spec.ts`, `sales-posts.service.spec.ts` | Caminho permitido para grupos que o afiliado já tem; não é publicação automática |
| Instagram | `instagram.publisher.ts:43-74` → Graph `/media` + `/media_publish` | Exige `imageUrl`; **campanhas nunca enviam imagem** (`campaigns.service.ts:353`), então sempre falha em campanha | `instagram.publisher.spec.ts:4` | Parcial |
| X | `x.publisher.ts:51` → `api.twitter.com/2/tweets` (OAuth 1.0a) | Não checa 280 caracteres nem cota do tier | `x.publisher.spec.ts:4,15` | Parcial, não verificada |
| Postiz | `postiz.publisher.ts:66` → `api.postiz.com/public/v1/posts` ou `baseUrl` livre | Agregador, não é API da rede; `baseUrl` livre = SSRF | `postiz.publisher.spec.ts:4,12` | Parcial |
| WeChat | `wechat.publisher.ts:73,97,126` → `draft/add` + `freepublish/submit` | Precisa de `thumbMediaId` do usuário; `freepublish` é assíncrono: envio aceito não prova publicação | `wechat.publisher.spec.ts:4` | Parcial |
| Weibo | `weibo.publisher.ts:54` → `statuses/share.json` | Baixa `imageUrl` arbitrária no servidor (SSRF); domínio seguro do app não é garantido | `weibo.publisher.spec.ts:4` | Parcial, não verificada |
| VK | `vk.publisher.ts:53` → `wall.post` | Só texto; checa `post_id` | `vk.publisher.spec.ts:4` | Parcial |
| LINE | `line.publisher.ts:49` → `message/broadcast` | **Envia a todos os seguidores** e gasta cota mensal da conta | `line.publisher.spec.ts:4` | Parcial |
| Notion | `notion.publisher.ts:55` → `/v1/pages` | Não é rede social; não checa 2000 caracteres | `notion.publisher.spec.ts:4` | Parcial |
| TikTok Shop | Nenhuma: sempre `success:false` | Nada impede anexar a post ou campanha | sem teste | **Não publica** |
| SAAS_FEED | Nenhuma: marca `SENT` sem I/O | Aparece no feed público `GET /automation/posts/feed/public` | sem teste | **Não publica fora do SIL** |

Conclusão para produto e marketing: só **Telegram e Discord** podem ser anunciados como publicação automática. Os
outros nove devem aparecer como "beta / não verificado" até um teste com conta real, e TikTok Shop e SAAS_FEED não
publicam em rede externa. Isso corrige a tabela de canais do doc anterior (`origin/docs/sil-business-rules`), que
listava WhatsApp, Instagram, X, WeChat, Weibo, VK, LINE, Notion e Postiz como publicando.

## Regras críticas (forma completa)

### BR-PUB-001 — Estados do post só mudam pelas transições permitidas

- **Domínio:** Publicação · **Tipo:** técnica · **Status:** implementada · **Prioridade:** P0
- **Descrição:** `DRAFT → SCHEDULED | CANCELED`; `SCHEDULED → ASSISTED | SENT | FAILED`; `ASSISTED → SENT | FAILED`
  (envio assistido, BR-CHAN-014); `FAILED → SENT | FAILED`; `SENT` e `CANCELED` são finais; mesma origem e destino é
  no-op.
- **Objetivo de negócio:** um post enviado nunca volta a rascunho nem é reenviado por engano.
- **Ator:** sistema e usuário (aprovar, rejeitar).
- **Validações obrigatórias:** `assertValidSalesPostTransition` antes de toda mudança.
- **Fluxos alternativos:** `SCHEDULED → CANCELED` **implementada** (`add-chatbot-actions`, BR-CHAT-017): só por `cancelScheduled`, com CAS, sem alvo reivindicado ou enviado, `scheduledAt` a 60 s ou mais, removendo o job e com AuditLog; fora disso 409.
  `FAILED → SENT` está na tabela mas nunca acontece (dispatch só lê alvos `SCHEDULED`; o próprio código admite em
  `sales-post-transitions.ts:5-7`).
- **Impacto no banco:** `SalesPost.status`, `SalesPostTarget.status`.
- **Impacto na API:** `POST /automation/posts/:id/approve|reject`.
- **Evidência:** `automation/sales-post-transitions.ts:9-39`.
- **Cenários de teste:** existentes `sales-post-transitions.spec.ts:7-33`. Falta: cancelar post `SCHEDULED` (quando
  a regra existir).

### BR-PUB-002 — Um post é enviado no máximo uma vez por alvo

- **Domínio:** Publicação · **Tipo:** técnica (idempotência) · **Status:** parcial · **Prioridade:** P0 ·
  **Candidata a OpenSpec**
- **Descrição:** retry, aprovação dupla, clique duplo ou job duplicado não podem gerar duas mensagens no mesmo
  canal.
- **Objetivo de negócio:** post duplicado é spam no grupo do afiliado e pode banir o bot.
- **Ator:** sistema (worker BullMQ), usuário (aprovar, `run-once`).
- **Pré-condições:** post `SCHEDULED`.
- **Validações obrigatórias (desejadas):** claim atômico do alvo (`updateMany where status = SCHEDULED`) antes de
  publicar; `jobId` determinístico no enqueue; unique `(salesPostId, connectionId)` em `SalesPostTarget`.
- **O que já existe:** retry só para falha transitória e só para alvos ainda `SCHEDULED`; alvo enviado vira `SENT` e
  não é reenviado; última tentativa vira `FAILED`; campanha tem unique `(campaignId, jobId)` (BR-CAMP-020).
- **Lacunas (verificadas):**
  1. `approve` lê `DRAFT` e faz `updateMany where {id, userId}` **sem** `status: 'DRAFT'`: duas aprovações
     simultâneas enfileiram duas vezes (`sales-posts.service.ts:159-168`).
  2. Enqueue sem `jobId` e dispatch sem claim atômico: dois jobs do mesmo post publicam os dois
     (`queue/sales-post-dispatch-queue.service.ts:17-26`; `sales-posts.service.ts:278-313`).
  3. Queda entre publicar e gravar `SENT` → retry reenvia (entrega pelo menos uma vez).
  4. `run-once` com `jobId = null` não colide na unique.
  5. Retomada após `P2002` em campanha republica se a primeira tentativa já tinha publicado
     (`campaigns.service.ts:291`).
- **Resultado esperado:** no máximo uma mensagem por (post, alvo).
- **Impacto no banco:** unique em `SalesPostTarget(salesPostId, connectionId)`; possível coluna de claim
  (`dispatchingAt`).
- **Impacto na API:** `approve` passa a responder 409 na segunda chamada concorrente.
- **Evidência:** ver lacunas; política da fila: 3 tentativas, backoff exponencial 5 s
  (`queue/sales-post-dispatch-queue.service.ts:17-26`).
- **Cenários de teste:** existentes `sales-posts.service.spec.ts:196,271,298,314`; `test/sales-post-retry.e2e-spec.ts:67,198,257,294`.
  Faltam: duas aprovações concorrentes → 1 envio; dois jobs do mesmo post → 1 envio por alvo; `run-once` duplo →
  1 post.

### BR-PUB-003 — Publicar exige plano com automação, cota e conexões próprias ativas

- **Domínio:** Publicação · **Tipo:** comercial (cota, plano) + técnica · **Status:** parcial · **Prioridade:** P0 ·
  **Candidata a OpenSpec**
- **Descrição:** criar ou aprovar um post exige usuário ativo, assinatura válida, plano com `automaticModeEnabled`,
  cota mensal disponível e pelo menos uma conexão do próprio usuário, ativa.
- **Objetivo de negócio:** publicação é recurso pago e limitado por plano.
- **Ator:** usuário (API, painel, bot do Telegram), sistema (campanha).
- **Validações obrigatórias:** `PlanFeatureGuard` nas rotas de `/automation/posts` e `/automation/connections`;
  `hasAutomationAccess` no `/divulgar` do bot, na abertura e imediatamente antes de criar o post (o guard só roda em
  rota HTTP); `assertCanPublish`; link de afiliado do próprio usuário com produto `APPROVED`; conexões
  `{id, userId, isActive}`.
- **Fluxo esperado:** post manual nasce `SCHEDULED` e entra na fila.
- **Fluxos alternativos:** conexão alheia, inativa ou id duplicado → 404; link alheio ou produto não aprovado → 404.
- **Lacunas:** nenhuma aberta neste ponto.
- **Corrigido (decisão do dono em 2026-11-16: "para utilizar os bots tem que fazer pagamento"):** `assertCanPublish`
  passa a exigir `plan.automaticModeEnabled`. Ele é o ponto único dos caminhos de publicação (composer, posts,
  campanhas), então o composer (`POST /sales-posts/compose`, publicar e agendar), que não tinha `PlanFeatureGuard` e só
  conferia assinatura válida e cota, deixa de publicar para FREE (assinatura FREE é válida: ativa e sem vencimento),
  para Iniciante (sem automação) e para quem teve o plano revogado por estorno. Rascunho do composer continua liberado.
  Provado em `test/fluxo-pagamento-afiliado-bots.e2e-spec.ts` (Postgres e Redis reais): antes, os três casos davam 201.
- **Corrigido:** o `/divulgar` do bot chamava `SalesPostsService.create` direto, sem `PlanFeatureGuard`, e
  `assertCanPublish` não olha `automaticModeEnabled`: plano sem automação publicava pelo Telegram. Change
  `fix-telegram-divulgar-plan-gate`.
- **Lacunas antigas, já resolvidas no código (#63, #208):** a cota não conta `DRAFT` nem `CANCELED`
  (`QUOTA_FREE_SALES_POST_STATUSES`; `FAILED` também não conta desde o #69: não chegou ao canal) e é conferida sob trava do usuário
  (`lockUserPublishing`) na criação, ao sair de `DRAFT`, no composer e nas campanhas; `approve` revalida assinatura e
  cota (`sales-posts.service.ts:305-306`).
- **Impacto no banco:** leitura de `Subscription`/`Plan`; contagem de `SalesPost`.
- **Impacto na API:** `POST /automation/posts`, `POST /automation/posts/:id/approve`; comando `/divulgar` do bot.
- **Evidência:** `sales-posts.service.ts:59-92,229-244`; `guards/plan-feature.guard.ts:10-21`;
  `shared/plan-access/plan-access.service.ts:61-83,172-198,370-395`;
  `telegram-bot/telegram-product-wizard.service.ts:118-122,452-455`.
- **Cenários de teste:** existentes `sales-posts.service.spec.ts:75,87,102,116,141,151,166`;
  `plan-access.service.spec.ts:135-198`; `sales-posts.service.spec.ts:290,304` (aprovar com cota estourada → 403);
  `telegram-bot/telegram-product-wizard.service.spec.ts:316,328,342` (plano sem automação recusado na abertura e no
  último passo; erro ao consultar o plano não publica); `automation/sales-posts.plan-gate.http.spec.ts` (HTTP real,
  todas as rotas de `/automation/posts`: sem login 401, token falso, expirado ou sessão revogada 401, sem assinatura,
  cancelada, vencida ou plano sem automação 403, plano pago passa). Falta: composer com plano sem automação (depende
  da decisão de produto acima).
- **Pacote de posts extras (#557, etapa 1):** passou da cota mensal, `assertCanPublish` gasta 1 unidade do saldo do
  usuário (`PublicationPackCredit`, o pacote que vence primeiro, compare-and-set, no mesmo cliente/transação da
  checagem) antes de recusar com 403. Crédito idempotente por `paymentId`; pacote vencido não conta. Decisão do dono em
  2026-11-16: dois pacotes de 250 posts, validade contada da compra: 12 meses por R$ 59,00 (`pack_250_12m`) e 1 mês
  (`pack_250_1m`, **preço pendente do dono**, indisponível para compra). A compra (checkout do Mercado Pago e crédito no webhook)
  é BR-PAY-021; o 403 de cota agora orienta a comprar o pacote.
  `shared/plan-access/publication-pack.ts`; `publication-pack.spec.ts`, `plan-access.service.spec.ts`.

### BR-CHAN-001 — Vínculo de conta do Telegram/Discord só pelo dono

- **Domínio:** Canais · **Tipo:** técnica (segurança) · **Status:** parcial · **Prioridade:** P0 ·
  **Candidata a OpenSpec** (change `fix-telegram-link-binding` existe e não está implementada)
- **Descrição:** ligar uma conta do Telegram ou Discord ao usuário do SIL exige um código de uso único que só o
  dono da conta do SIL recebe.
- **Objetivo de negócio:** quem controla o bot age com as credenciais e a cota do usuário (`/divulgar`).
- **Ator:** usuário no Telegram/Discord.
- **O que existe:** deep link com 128 bits e TTL 15 min; código por e-mail de 6 dígitos com TTL 10 min; só o hash
  SHA-256 é gravado; uso único; uma conta de Telegram/Discord já ligada a outro usuário é recusada. Discord: código
  de 128 bits, TTL 15 min, assinatura Ed25519 do corpo.
- **Lacunas (verificadas):** o código por e-mail **não é amarrado ao `telegramId` que pediu**: um atacante faz
  `/vincular <e-mail da vítima>` e tenta `/confirmar` com códigos de 6 dígitos, sem limite de tentativas (webhook
  sem throttle), e cada `/vincular` manda e-mail à vítima; confirmação não é atômica
  (`telegram-bot/telegram-bot.service.ts:290-326`). Discord não checa o timestamp (replay) e Telegram não deduplica
  `update_id`.
- **Impacto no banco:** `TelegramLinkCode` precisa guardar o `telegramId` solicitante e contador de tentativas.
- **Impacto na API:** comandos `/vincular`, `/confirmar`; `POST /telegram-bot/webhook`.
- **Evidência:** `telegram-bot/telegram-bot.service.ts:13-14,209-212,263-266,290-340,431-443`;
  `discord-bot/infrastructure/discord-signature.verifier.ts:16-36`; `discord-bot/application/discord-bot.service.ts:13,36-48,79-127`.
- **Cenários de teste:** existentes `discord-signature.verifier.spec.ts:19-53`, `discord-bot.service.spec.ts:48,71,85`;
  Telegram sem teste. Faltam: código confirmado por outro `telegramId` → recusado; 5 códigos errados → bloqueio;
  confirmação concorrente → 1 vínculo.

### BR-CHAN-003 — URL de canal informada pelo usuário não pode atingir a rede interna

- **Domínio:** Canais · **Tipo:** técnica (segurança) · **Status:** ausente · **Prioridade:** P0 ·
  **Candidata a OpenSpec** (change `block-ssrf-in-channel-integrations` só tem as mensagens de erro fixas)
- **Descrição:** URLs vindas do usuário (webhook do Discord, `baseUrl` do Postiz, `imageUrl` do Weibo/Instagram) só
  podem apontar para hosts oficiais, em https, com timeout.
- **Lacunas:** sem allowlist, sem bloqueio de IP privado, sem timeout; o módulo B ainda faz POST de teste na URL
  **sem exigir plano** e devolve `error.message` (oráculo).
- **Evidência:** `automation/publishers/discord.publisher.ts:43`; `postiz.publisher.ts:60-66`; `weibo.publisher.ts:47`;
  `modules/social-connections/social-connections.service.ts:25,172-176,201`.
- **Cenários de teste (faltam):** `webhookUrl = http://169.254.169.254/...` → 400 no cadastro; host fora de
  `discord.com` → 400; destino lento → timeout e alvo `FAILED` retentável.
- **Observação:** `test/sales-post-retry.e2e-spec.ts:46` usa webhook em `localhost` e vai quebrar quando a regra
  existir.

## Demais regras (forma compacta)

| ID | Nome | Status | Prior. | Regra / comportamento | Evidência | Testes |
|---|---|---|---|---|---|---|
| BR-CHAN-002 | Um só módulo de conexões | contraditória | P1 | Dois módulos vivos: A `/automation/connections` (usado pelo frontend, aceita os 13 canais, credencial livre sem validação nem teste, com `PlanFeatureGuard`) e B `/social-connections` (só Telegram/Discord, testa ao salvar, **sem** `PlanFeatureGuard`, devolve a credencial criptografada nas respostas). **Candidata a OpenSpec** | `automation/social-connections.controller.ts:19-50`; `social-connections/social-connections.controller.ts:28`; `social-connections/social-connections.service.ts:23,35-71,141-156` | sem teste |
| BR-CHAN-004 | Credencial criptografada e nunca devolvida | parcial | P0 | AES-256-GCM (chave via scrypt, sal fixo). Módulo A nunca seleciona a credencial; módulo B devolve a linha inteira | `shared/crypto/credential-crypto.service.ts:5-49`; `automation/social-connections.service.ts:10-21` | sem teste direto |
| BR-CHAN-005 | Limite de conexões por plano | implementada | P2 | Implementada por **BR-CHAN-015** (`Plan.maxSocialConnections`); esta linha só aponta para ela. A tela de Bots mostra os bots usados e o teto (`GET /automation/bots/summary`, campo `connectionUsage`). **Decidido pelo dono em 2026-11-16:** Grátis 0, Iniciante 1, Profissional 5, Agência 20, Enterprise ilimitado (valores do seed). | `shared/plan-access/plan-access.service.ts` (`assertCanCreateConnection`, `getConnectionUsage`); `automation/connection-monitor.service.ts` | `plan-access.service.spec.ts`, `connection-monitor.service.spec.ts` |
| BR-CHAN-013 | Plataformas de divulgação liberadas por plano | parcial | P2 | `Plan.enabledPlatforms` (padrão: todas, nenhum plano restringe hoje). Plataforma fora do plano: 403 ao criar conexão (módulo A) e ao criar post manual, e o `dispatch` não envia (alvo `FAILED`, "Plataforma não incluída no plano"). **Em aberto, decisão do dono:** quais plataformas cada plano restringe, corte imediato ou carência, e o preço. **`WHATSAPP_ASSISTED` (BR-CHAN-014) acompanha `WHATSAPP`:** é liberada quando o plano inclui `WHATSAPP`, por mapeamento central em `PlanAccessService` (`PLATFORMS_THAT_FOLLOW`), sem backfill de `Plan.enabledPlatforms`; se o dono quiser um preço ou corte próprio para ela, é decisão dele. **Lacunas:** módulo B (`/social-connections`) não checa; composer, campanha e aprovação só são barrados no `dispatch`, não com 403 | `shared/plan-access/plan-access.service.ts`; `automation/sales-posts.service.ts`; `automation/social-connections.service.ts` | `plan-access.service.spec.ts`, `sales-posts.service.spec.ts`, `social-connections.service.spec.ts` |
| BR-CHAN-006 | Excluir conexão preserva histórico | contraditória | P1 | Cascade apaga `SalesPostTarget` e `Campaign`; post sem alvos vira `SENT` (`[].every()`), e `approve` passa com 0 = 0 (#70). **Candidata a OpenSpec** | `prisma/schema.prisma:575,670`; `sales-posts.service.ts:151,342-350` | sem teste |
| BR-CHAN-007 | TikTok Shop não recebe post | ausente | P2 | Publisher sempre falha, mas nada impede escolher a conexão | `publishers/tiktok-shop.publisher.ts:12-17` | sem teste |
| BR-CHAN-008 | Webhook do Telegram autenticado | implementada | P0 | Segredo obrigatório comparado em tempo constante. Sem força mínima e sem limite de tentativas (#80) | `telegram-bot/telegram-bot.controller.ts:34,42-45` | sem teste |
| BR-CHAN-009 | `/logs` do Discord só para ADMIN/ANALYST | parcial | P1 | Política correta, mas a resposta não é efêmera: logs de vários usuários aparecem no canal público do Discord | `discord-bot/domain/automation-log-access.policy.ts:8-12`; `discord-bot.service.ts:129-174` | `automation-log-access.policy.spec.ts:4,8`; `discord-bot.service.spec.ts:107-135` |
| BR-CHAN-014 | WhatsApp em envio assistido: nada vira `SENT` sem confirmação do dono | implementada | P2 | Plataforma `WHATSAPP_ASSISTED`: a conexão tem só rótulo (credencial `{}` cifrada; o DTO dispensa credencial só para ela) e o publisher não chama API. No disparo (`dispatch` e execução de campanha) o destino vira `ASSISTED`, sem `sentAt`, e o post fica `ASSISTED` enquanto houver destino assistido pendente. `GET /automation/posts/:id` traz, só nos destinos `ASSISTED` e só ao dono, `assisted: { text, waMeUrl }` (`https://wa.me/?text=` + `encodeURIComponent(texto)`, texto = `target.message ?? salesPost.message`). `POST /automation/posts/:id/targets/:targetId/confirm-sent` (autenticada, limite global) é compare-and-set escopado pelo dono: 404 se não for dele, 409 se não estiver `ASSISTED`; o último confirm fecha o post (`SENT`, ou `FAILED` se algum destino falhou). Conta na cota do plano como qualquer post fora de `DRAFT`/`CANCELED` e ocupa o canal na cadência e no dedupe. **Limites:** o `wa.me?text=` só leva texto (sem imagem); "enviado" é declaração do dono, não prova de entrega; sem "descartar": destino não confirmado fica `ASSISTED`. **Em aberto, decisão do dono:** preço ou corte comercial próprio (hoje acompanha `WHATSAPP`, BR-CHAN-013); lembrete para destino pendente. Sem automação não oficial do WhatsApp ([../WHATSAPP_LIMITES.md](../WHATSAPP_LIMITES.md)) | `automation/sales-posts.service.ts` (`dispatch`, `findOne`, `confirmAssistedSent`); `automation/publishers/whatsapp-assisted.publisher.ts`; `automation/sales-post-transitions.ts`; `campaigns/campaigns.service.ts` (`publishAndClose`); `shared/plan-access/plan-access.service.ts` | `sales-posts.service.spec.ts`, `whatsapp-assisted.publisher.spec.ts`, `sales-post-transitions.spec.ts`, `plan-access.service.spec.ts`, `response-leaks.spec.ts`, `campaigns.service.spec.ts` |
| BR-CHAN-015 | Limite de grupos/canais conectados por plano | implementada | P1 | `Plan.maxSocialConnections` (nulo = ilimitado, `0` = nenhum). Seed (**decisão do dono, 2026-11-16**): FREE 0, Iniciante 1, Profissional 5, Agência 20, Enterprise ilimitado. O Iniciante conecta 1 canal mas não tem publicação automática (`automaticModeEnabled` falso), então o `PlanFeatureGuard` ainda barra as rotas de `/automation`. Cada grupo/canal é uma `SocialConnection`; conta todas as do usuário, de qualquer plataforma, ativas ou não. Os 3 caminhos que criam conexão (`POST /automation/connections`, módulo `social-connections`, OAuth do TikTok Shop) chamam `assertCanCreateConnection` dentro da transação da criação, sob trava advisory por usuário. Passou do teto: 403 com o limite; plano `0`: 403 "não inclui conexão". Downgrade ou estorno: as conexões existentes ficam, só não cria nova. No TikTok Shop o 403 vira o `tiktok=error` genérico do redirect | `shared/plan-access/plan-access.service.ts` (`assertCanCreateConnection`); `automation/social-connections.service.ts`; `social-connections/social-connections.service.ts`; `automation/tiktok-shop/tiktok-shop.service.ts` | `plan-access.service.spec.ts`; `automation/social-connections.service.spec.ts`; `test/fluxo-pagamento-afiliado-bots.e2e-spec.ts` (cenário 7) |
| BR-CHAN-016 | WhatsApp em grupos pelo Omni Z-API: opt-in e declaração de bot admin + grupo só-admin-fala | implementada | P1 | Exceção aprovada pelo dono em 2026-11-18 à regra "só API oficial". (1) Sem `ZapiConsent` (aceite explícito do termo de risco, auditado) nada conecta nem publica. (2) Só canal e Secret Key do próprio cliente (canal `Z_API_WHATSAPP`); credencial cifrada em `SocialConnection` (`WHATSAPP_ZAPI`), nunca devolvida. (3) O Omni **não** permite verificar admin nem só-admin-fala (docs: grupos "não suportado"/"em desenvolvimento"): o cliente **declara** as duas condições, a data fica em `adminDeclaredAt` e **sem ela o publisher recusa a credencial**; quando o Omni liberar metadados de grupo, a verificação real volta (ver guia). (4) Só se cria conexão por `POST /zapi/connections`; `POST /automation/connections` com `WHATSAPP_ZAPI` responde 400. (5) Plano sem `maxZapiSendsPerDay` > 0 não usa (403). Ler/monitorar grupos continua proibido. | `modules/zapi/` (`domain/group-eligibility.ts`, `application/zapi-access.service.ts`, `application/zapi-connection.service.ts`, `application/zapi-send.service.ts`); `automation/social-connections.service.ts` | `modules/zapi/domain/domain.spec.ts`, `application/application.spec.ts`, `automation/social-connections.service.spec.ts` |
| BR-CHAN-017 | Limites anti-banimento do WhatsApp em grupos (Omni Z-API) | implementada | P1 | Em todo envio, nesta ordem, sem gastar cota em recusa: silêncio 22h-7h (Brasília), teto diário do plano (`Plan.maxZapiSendsPerDay`, soma das instâncias), aquecimento (10/dia nos 3 primeiros dias de número novo), teto por hora (10), intervalo mínimo 90 s + 0-60 s aleatórios por canal (o Omni não tem atraso na chamada). Falha fechado (Redis fora = não envia). Só intervalo e guarda fora do ar têm retry. **Valores por plano provisórios (seed: Profissional 60, Agência 150, Enterprise 300): decisão do dono.** O silêncio noturno só pode ser desligado (`ZAPI_QUIET_*` = 0) em teste local, nunca em produção. Detalhes: `docs/ZAPI_WHATSAPP_GRUPOS.md` | `modules/zapi/domain/send-policy.ts`, `infrastructure/redis-send-throttle.ts`, `application/zapi-send.service.ts` | `domain.spec.ts`, `redis-send-throttle.spec.ts`, `application.spec.ts` |
| BR-CHAN-018 | WhatsApp em grupos: o mesmo texto não é repetido nem espalhado (anti-banimento) | implementada | P1 | **Decisão do dono, 2026-11-27.** (1) A mesma mensagem não vai duas vezes ao mesmo grupo em 24 h: falha sem retry, com o motivo no post. (2) A mesma mensagem não vai a mais de 3 grupos diferentes do mesmo número em 60 min: o post é adiado com retry até a janela liberar. Nos dois casos nada é enviado e nenhuma cota é gasta. O texto é normalizado (maiúsculas e espaços não contam; link diferente = mensagem diferente) e só o hash `sha256` vai ao Redis, com validade da janela; nunca o texto. O registro só acontece após envio bem-sucedido. Falha fechado (Redis fora = não envia, retry). Janelas e limites em `ZAPI_DUPLICATE_WINDOW_HOURS` (24), `ZAPI_SPREAD_MAX_GROUPS` (3) e `ZAPI_SPREAD_WINDOW_MINUTES` (60). **Lacunas:** checar e registrar não são atômicos (dois posts iguais simultâneos podem passar juntos); o texto de adiamento diz "última hora" fixo. **Limite:** reduz o risco de banimento, não o elimina | `modules/zapi/domain/content-policy.ts`, `infrastructure/redis-content-guard.ts`, `application/zapi-send.service.ts` | `content-policy.spec.ts`, `redis-content-guard.spec.ts`, `application.spec.ts` |
| BR-CHAN-019 | Conexão pelo bot da plataforma (Telegram) | implementada | P1 | **Decisão do dono, 2026-12-12.** `POST /telegram-bot/connect-code` gera um código de uso único (15 min, amarrado a quem o gerou); o usuário adiciona o bot ao grupo e envia `/conectar CODIGO`. O bot confere que o remetente tem a conta vinculada, é o dono do código e é administrador do chat (`getChatMember`); em canal, a postagem do administrador já prova isso. A conexão guarda só o `chatId` (`viaPlatformBot`, `platformChatId` único por plataforma: um chat, um dono) e o publisher usa `TELEGRAM_BOT_TOKEN` do ambiente. O código só é gasto depois de tudo validado. `my_chat_member` com `left`/`kicked` pausa a conexão; reconectar a reativa. Limite de conexões e plataforma do plano valem como no cadastro manual. **Discord:** `POST /discord-bot/connect-code` devolve o comando e o link para adicionar o bot; no canal, `/conectar codigo:CODIGO` confere que quem chamou tem a conta vinculada, é o dono do código e gerencia o servidor, e que o bot pode ver o canal, enviar mensagens e inserir links. O publisher envia por `POST /channels/{id}/messages` com `DISCORD_BOT_TOKEN`. O Discord não avisa a remoção do bot por este endpoint: a conexão segue ativa e o envio passa a falhar. |
| BR-CHAN-020 | Bot próprio só com `Plan.allowOwnBot` | implementada | P1 | **Decisão do dono, 2026-12-12.** O cliente usa os bots do SIL (Telegram e Discord) e só cadastra as chaves de API; token de bot ou webhook do próprio usuário exige `Plan.allowOwnBot` (padrão `false`; a migration não libera nada, e qual plano recebe é do dono). Sem a flag: 403 ao criar e ao trocar a credencial; conexão própria que já existe segue publicando (renomear e desativar continuam livres). Sem assinatura válida também recusa. **Tela (2026-12-30):** o painel não oferece mais campo de token de bot do Telegram nem de webhook do Discord, nem para planos com a flag. Change `bots-da-plataforma-e-verificacao-de-usuario` | `shared/plan-access/plan-access.service.ts` (`assertCanUseOwnBot`); `automation/social-connections.service.ts`; `social-connections/social-connections.service.ts` | `plan-access.service.spec.ts`; `automation/social-connections.service.spec.ts`; `social-connections/social-connections.service.spec.ts` |
| BR-CHAN-021 | API oficial do WhatsApp fora por enquanto | implementada | P1 | **Decisão do dono, 2026-12-30.** Tudo do WhatsApp acontece dentro do SIL: o usuário usa o próprio número em grupos (`/zapi`, QR Code, com termo de risco) ou o envio assistido. `POST /automation/connections` recusa `WHATSAPP` (Cloud API) com 400 e o painel não oferece a opção. Conexão oficial que já existe continua publicando. O diálogo "Conectar canal" abre, sem sair da tela, a etapa do QR Code e a dos bots do Telegram e do Discord (decisão do dono, 2026-12-31). No Telegram, o dono confirmou na mesma decisão que a pessoa não usa bot próprio (BR-CHAN-020: nenhum plano tem `allowOwnBot`). | `automation/social-connections.service.ts` | `automation/social-connections.service.spec.ts`; `connection-form-dialog.test.tsx` |
| BR-CHAN-010 | Bot responde link de afiliado em grupo | implementada, não documentada | P2 | URL de loja postada por usuário vinculado num grupo recebe resposta com link de afiliado | `telegram-bot/telegram-bot.service.ts:175-206` | sem teste |
| BR-CHAN-011 | `/stats` e `/divulgar` do Telegram só no chat privado | implementada | P2 | Em grupo, a resposta vai para todos os membros: `/stats` mostraria links e cliques da conta e `/divulgar` listaria os links de afiliado (e o assistente não segue a conversa em grupo, texto livre é ignorado lá). Em `group`/`supergroup` o bot só responde, em reply, qual comando enviar no privado, sem consultar a conta (mesma resposta com ou sem vínculo). `/gerarlink`, `/montarproduto` e o link automático em grupo (BR-CHAN-010) não mudam | `telegram-bot/telegram-bot.service.ts` (`PRIVATE_ONLY_COMMANDS`) | `telegram-bot.service.spec.ts` (describe "/stats e /divulgar só no chat privado") |
| BR-PUB-004 | Aprovar rascunho | parcial | P1 | Só `DRAFT`, conexões próprias e ativas; revalida o cupom (409 se venceu e o código está no texto, BR-COUP-001); sem revalidar plano nem cota | `sales-posts.service.ts:136-177,201-221` | `sales-posts.service.spec.ts:141,151,166` |
| BR-PUB-005 | Rejeitar rascunho | implementada | P3 | `DRAFT → CANCELED` no post e nos alvos | `sales-posts.service.ts:179-199` | sem teste |
| BR-PUB-006 | Falha isolada por alvo | implementada | P1 | Erro em um canal não impede os outros; credencial ilegível = `FAILED` permanente; conexão inativa = "Canal desativado" | `sales-posts.service.ts:301-324` | `sales-posts.service.spec.ts:207,229,240` |
| BR-PUB-007 | Retry só de falha transitória | implementada | P1 | Rede, 429 e 5xx são retentáveis; erro de terceiro nunca é gravado (mensagens fixas) | `publishers/publisher-errors.ts:4-27`; `sales-posts.service.ts:329-367` | `__mocks__/publisher-contract.ts:33-79`; e2e :67,198 |
| BR-PUB-008 | Resultado agregado do post | implementada | P2 | Sem alvos pendentes: todos `SENT` → `SENT`; qualquer falha → `FAILED` (sucesso parcial = `FAILED`) | `sales-posts.service.ts:342-360` | `sales-posts.service.spec.ts:253,314` |
| BR-PUB-009 | Ritmo por canal | parcial | P1 | Intervalo mínimo e máximo de posts em 24h por canal, valendo para campanha, composer e post manual; limites vêm do plano (`minChannelIntervalMinutes`, `maxPostsPerChannelPerDay`), nulos até o dono definir os valores (#478). Canal no limite fica de fora da execução e o motivo vai no alvo CANCELED | `automation/publish-guard.service.ts`, `campaigns/campaigns.service.ts` | `publish-guard.service.spec.ts`, `campaigns.service.spec.ts` |
| BR-PUB-010 | Aviso "link de afiliado" em todo post | implementada | P1 | Todo post com link de afiliado (campanha, composer, rascunho aprovado, post manual com `affiliateLinkId`) leva o aviso, com ou sem cupom. Montado no envio, idempotente (não duplica o aviso do template). Post manual de texto livre sem `affiliateLinkId` não leva: o aviso seria falso (não há como saber que o texto tem link de afiliado) | `content/publication-message.service.ts`; `content/utils/publication-message.ts`; `automation/sales-posts.service.ts` (`dispatch`) | `utils/publication-message.spec.ts`; `sales-posts.service.spec.ts` (texto final no envio) |
| BR-PUB-011 | Assinatura e limite de caracteres no envio | implementada | P2 | O texto final de cada alvo é corpo + aviso + assinatura do canal (nome da marca, link da marca e rodapé, BR-CONT-008; revalidada no envio, falha fechada), na mesma função da prévia (`PublicationMessageService`). Acima do limite (`getChannelCharLimit`, com o teto de 1024 da legenda de foto do Telegram) só o corpo é encurtado, com reticências: URL, marcador (👉), linhas depois do link, aviso e assinatura ficam inteiros. Se nem esses cabem, o alvo falha (`Texto acima do limite de caracteres do canal`) e nada é enviado cortado; no composer vira 400 `TEXT_TOO_LONG` | `content/publication-message.service.ts`; `content/utils/publication-message.ts`; `automation/sales-posts.service.ts` (`dispatch`) | `utils/publication-message.spec.ts`; `sales-posts.service.spec.ts` (texto final no envio) |
| BR-PUB-012 | Preço e estoque antes de publicar | implementada | P2 | No `dispatch`, uma consulta por post com `affiliateLinkId` (`ProductCheckService`, via `validateProductUrl`): produto indisponível (`availability` esgotado, pausado, inativo etc.) ou preço acima da tolerância (`PRODUCT_PRICE_TOLERANCE_PERCENT`, padrão 5%) sobre o preço de referência de `Product.price` faz o alvo falhar com mensagem fixa e nada é publicado; queda de preço não bloqueia. **Falha aberta:** sem preço de referência, sem dados, marketplace sem provider, erro, 429 ou timeout publicam como sempre. Só eBay, Etsy e Mercado Livre devolvem `availability` hoje; os outros só têm a conferência de preço. **Confirmado pelo dono em 2026-11-16:** tolerância de 5%, timeout de 4 s e a consulta não conta na cota de prévias do plano. Recusa de rascunho com cupom vencido: BR-COUP-001 | `automation/product-check.service.ts`; `automation/sales-posts.service.ts` (`dispatch`) | `product-check.service.spec.ts`, `sales-posts.service.spec.ts` |
| BR-PUB-012 | Feed público SAAS_FEED | implementada, não documentada | P2 | Rota pública sem autenticação mostra posts e nome do autor; qualquer usuário com automação cria a conexão pela API | `sales-posts.controller.ts:19`; `sales-posts.service.ts:246-266` | sem teste |
| BR-PUB-013 | Logs de posts para admin | implementada | P3 | ADMIN/ANALYST, 200 linhas; ANALYST vê e-mail do dono | `sales-posts.controller.ts:25-33`; `sales-posts.service.ts:41,111-121` | sem teste |

## Inconsistências

- `TELEGRAM_DISCORD_SETUP.md`: "Testar conexão" e "audit logs" só existem no módulo B, que o frontend não usa;
  campanha com Telegram **e** Discord e "horários" não existe (`Campaign` tem um `connectionId` e só intervalo).
- Doc anterior: "Discord valida URL do webhook (#97)" é falso; "cota atômica e não conta rascunho" é falso.
- `MANUAL` no doc anterior é "modo de aprovação"; no código é "disparo manual, publica sem aprovação".
- Campanha `AUTOMATIC` publica de forma síncrona sem retry; aprovação passa pela fila com retry.

## Riscos de negócio

1. Sequestro do vínculo do Telegram (BR-CHAN-001): publicação com a conta e a cota da vítima.
2. SSRF pelo módulo B, sem plano (BR-CHAN-003).
3. Post duplicado (BR-PUB-002) e inundação de canal (BR-PUB-009): banimento de bot, denúncia de spam.
4. Promessa falsa de canal: vender WhatsApp/Instagram/X como "publica automaticamente" sem teste real.
5. LINE envia a todos os seguidores; Instagram sempre falha em campanha.

## Dúvidas para decisão humana

- Remover o módulo B ou fundir no A?
- Os nove canais não verificados ficam visíveis como "beta" ou escondidos até teste com conta real?
- `MANUAL` significa aprovação manual ou disparo manual?
- Intervalo mínimo por canal ou teto diário? Limite de conexões por plano?
- Sucesso parcial continua `FAILED` ou ganha status próprio?
- Excluir conexão deve ser exclusão lógica para manter o histórico?
