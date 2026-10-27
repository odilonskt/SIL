# Tasks

Regra: em cada grupo de correção, primeiro o teste que reproduz a falha (e **falha** pelo motivo certo), depois a
correção, depois a revisão com a skill `security-review`. Specs `*.spec.ts` ao lado do código, `PrismaService`
simulado, nenhuma rede real. Node roda no Windows (ver `CLAUDE.md`); migrations só com `prisma migrate deploy`.
Ordem entre grupos: 1 antes de 2; 3 (schema) antes de 4, 5 e 7; `fix-client-ip-trust-proxy` antes de confiar nos
limites por IP em produção.

## 1. Frontend: respeitar o teto de listagem (agente `frontend`)

- [ ] 1.1 Trocar `limit: 100` por `limit: 50` em `components/affiliate-links/affiliate-links-list.tsx`, `components/automations/automation-wizard.tsx` e `components/feedback/feedback-list.tsx`. Verificar com `grep -rn "limit: 100" packages/frontend/src` (sem resultado) e `yarn --cwd packages/frontend type-check`
- [ ] 1.2 Registrar issue de acompanhamento: seletores de produto sem busca perdem produtos acima de 50. Verificar com o link da issue na PR

## 2. Listagem pública de produtos (agente `backend`)

- [ ] 2.1 Testes vermelhos em `products/products.controller.spec.ts` (ou `products.http.spec.ts`) com `ValidationPipe({ whitelist, forbidNonWhitelisted, transform })` global: `?limit=100000000` dá 400 sem chamar `findAll`; `?page=abc` dá 400 (hoje 500 ou valor `NaN`); `?page=0` e `?limit=-5` dão 400; `?limit=50` chega ao serviço como 50; sem query chega `page=1`, `limit=10`; filtros `category` e `search` repassados. Verificar com `yarn --cwd packages/backend test products.controller` (os casos 400 falham)
- [ ] 2.2 Criar `products/dto/find-products-query.dto.ts` (modelo `feedback/dto/find-feedback-query.dto.ts`: `@Type(() => Number)`, `@IsInt`, `@Min(1)`, `@Max(50)`; `category` e `search` opcionais como `@IsString`) e usá-lo em `ProductsController.findAll` com `@Query() query`. Não tocar em `public-products.controller.ts`. Verificar com `yarn --cwd packages/backend test products public-products && yarn --cwd packages/backend type-check`
- [ ] 2.3 Revisão de segurança do grupo 2. Verificar com a skill `security-review` (sem achado aberto)

## 3. Schema e migration (agente `backend`)

- [ ] 3.1 Em `prisma/schema.prisma`: `StatusSubscriber` ganha `confirmedAt DateTime?`, `confirmTokenHash String? @unique`, `confirmExpiresAt DateTime?`, `confirmationSentAt DateTime?`; `Plan` ganha `maxAiGenerationsPerMonth Int @default(30)`; novo `model AiGeneration { id, userId (relação com User, onDelete Cascade), createdAt @default(now()), @@index([userId, createdAt]) }` (e o campo inverso em `User`). Criar a migration `prisma/migrations/<timestamp posterior a 20261008030000>_public_abuse_hardening/migration.sql` com os `ALTER TABLE`/`CREATE TABLE` e `UPDATE "StatusSubscriber" SET "confirmedAt" = "createdAt"`. Nunca `migrate reset`. Verificar com `yarn --cwd packages/backend prisma:generate && yarn --cwd packages/backend prisma migrate deploy` e `docker compose exec postgres psql -U postgres -d feedback_db -c 'select count(*) from "StatusSubscriber" where "confirmedAt" is null'` devolvendo 0
- [ ] 3.2 Declarar `ANALYTICS_LOG_RETENTION_DAYS` em `config/env.schema.ts` (`z.coerce.number().int().min(1).max(3650).default(90)`), com teste em `config/env.schema.spec.ts` (ausente vira 90; `0`, `-1` e `abc` lançam erro citando a variável) escrito antes. Verificar com `yarn --cwd packages/backend test env.schema`
- [ ] 3.3 Atualizar `prisma/seed.ts` com `maxAiGenerationsPerMonth` em cada plano (valores iniciais sugeridos no `design.md`, a confirmar). Verificar com `yarn --cwd packages/backend type-check`

## 4. Views e cliques sem inflar (agente `backend`)

- [ ] 4.1 Testes vermelhos de `RedisService` (`shared/redis/redis.service.spec.ts`, `ioredis` simulado): `claimOnce` devolve `true` e depois `false` com `SET key 1 EX <ttl> NX`; erro do Redis devolve `true` sem lançar. Verificar com `yarn --cwd packages/backend test redis.service` (falha: serviço não existe)
- [ ] 4.2 Testes vermelhos em `products.service.spec.ts`: `findOne` de id inexistente dá 404 sem `productViewLog.create`; produto `PENDING`/`REJECTED` dá 404 sem `create`; aprovado grava uma vez; três chamadas do mesmo IP gravam uma vez (`RedisService` simulado); IP diferente grava de novo; Redis falhando grava e responde 200. Em `affiliate-links.service.spec.ts`: link inexistente dá 404 sem `create`; cinco cliques do mesmo IP gravam uma vez e devolvem sempre `generatedUrl`; IPs diferentes gravam duas vezes; Redis falhando grava. Verificar com `yarn --cwd packages/backend test products.service affiliate-links.service` (os casos novos falham)
- [ ] 4.3 Criar `shared/redis/redis.module.ts` e `redis.service.ts` (`claimOnce(key, ttlSeconds)`, uma conexão `ioredis` com `REDIS_URL`, `enableOfflineQueue: false`, `maxRetriesPerRequest: 1`, encerra em `onModuleDestroy`). Verificar com `yarn --cwd packages/backend test redis.service`
- [ ] 4.4 Corrigir `ProductsService.findOne` (ler o produto, validar `APPROVED`, só então reservar a chave `dedupe:product-view:<id>:<sha256(ip)>` por 1800 s e gravar o log) e `AffiliateLinksService.registerClickAndGetTarget` (chave `dedupe:affiliate-click:<id>:<sha256(ip)>` por 600 s; `ip` ausente usa `unknown`). Importar `RedisModule` nos dois módulos. Verificar com `yarn --cwd packages/backend test products.service affiliate-links.service && yarn --cwd packages/backend type-check`
- [ ] 4.5 Teste vermelho do job de retenção (`data-retention/data-retention.service.spec.ts`): `updateMany` anula `ip`/`userAgent` só de registros com `createdAt` anterior ao corte, sem `deleteMany` nessas duas tabelas, segunda execução altera 0; apaga `StatusSubscriber` com `confirmedAt = null` e `createdAt` com mais de 7 dias, e só esses. Verificar com `yarn --cwd packages/backend test data-retention` (falha)
- [ ] 4.6 Criar o módulo `data-retention` (serviço + fila BullMQ `data-retention` com agendador diário via `upsertJobScheduler`, processador chamando o serviço), registrado no `AppModule`. Verificar com `yarn --cwd packages/backend test data-retention && yarn --cwd packages/backend type-check`
- [ ] 4.7 Revisão de segurança do grupo 4 (dedupe, chave sem IP em claro, falha aberta). Verificar com a skill `security-review` (sem achado aberto)

## 5. Cache do `/status` (agente `backend`)

- [ ] 5.1 Atualizar primeiro os testes de `health` criados por `add-specs-for-untested-modules` (se já aplicada) para o cache. Testes vermelhos em `health/health.service.spec.ts` com `jest.useFakeTimers` e `ioredis` simulado: 100 chamadas em 1 s dão 1 `$queryRaw` e 1 cliente Redis; 20 chamadas concorrentes com cache vazio dão 1 sondagem; passados 5 s uma nova sondagem roda; Redis caindo depois de 5 s vira `degraded`. Verificar com `yarn --cwd packages/backend test health.service` (falha: hoje cada chamada sonda)
- [ ] 5.2 Implementar o cache de 5 s e a promessa compartilhada em `HealthService.check` (sem mudar rota, isenções nem formato). Verificar com `yarn --cwd packages/backend test health && yarn --cwd packages/backend type-check`
- [ ] 5.3 Avisar `devops`/`fix-prod-compose-runtime` do atraso de até 5 s na detecção (a verificação 3.2 deve esperar 6 s). Verificar com a menção no PR

## 6. Inscrição de status com double opt-in (agente `backend`, páginas pelo `frontend`)

- [ ] 6.1 Testes vermelhos em `health/status-subscription.service.spec.ts`: endereço novo vira linha não confirmada com hash do token e 1 e-mail; 10 chamadas com o mesmo endereço (caixa variada) enviam 1 e-mail e dão 10 respostas iguais; reenvio após 1 h rotaciona o token; endereço confirmado não recebe e-mail e a resposta é igual; `confirm` válido, expirado, reutilizado e inventado (400 igual nos três); `unsubscribe` por POST com e sem token; `notifySubscribers` só para `confirmedAt` não nulo; links de cancelamento começam em `${FRONTEND_URL}/status/unsubscribe?token=`. Em `health.controller.spec.ts`: `GET /status/unsubscribe` responde 302 sem tocar `statusSubscriber`; sexta chamada a `subscribe` no minuto dá 429 (com `ThrottlerGuard`); `confirm` com corpo inválido dá 400. Verificar com `yarn --cwd packages/backend test status-subscription health.controller` (os casos novos falham)
- [ ] 6.2 Criar os DTOs `confirm-status.dto.ts` e `unsubscribe-status.dto.ts` (`token` string não vazia) e o e-mail `sendStatusSubscriptionConfirmationEmail` em `shared/mail/mail.service.ts`. Verificar com `yarn --cwd packages/backend type-check`
- [ ] 6.3 Reescrever `StatusSubscriptionService.subscribe` (normalização, upsert, hash do token, validade de 48 h, janela de 1 h por `confirmationSentAt`, resposta uniforme), adicionar `confirm`, mudar `unsubscribe` para POST, filtrar `notifySubscribers` por `confirmedAt`, apontar `unsubscribeUrl` ao frontend; no controller, `@Throttle({ default: { limit: 5, ttl: 60000 } })` em `subscribe`, rotas novas `POST confirm` e `POST unsubscribe` (limite global padrão) e `GET unsubscribe` virando redirect 302. Verificar com `yarn --cwd packages/backend test status-subscription health.controller && yarn --cwd packages/backend type-check`
- [ ] 6.4 (`frontend`) Testes vermelhos em `app/status/confirm/page.test.tsx` e `app/status/unsubscribe/page.test.tsx`: renderizar não chama `api.post`; o clique chama `"/status/confirm"` ou `"/status/unsubscribe"` com `{ token }` e mostra sucesso; erro mostra mensagem de erro. Verificar com `yarn --cwd packages/frontend test status` (falha)
- [ ] 6.5 (`frontend`) Criar as duas páginas (client components, `lib/api.ts`, tokens de cor semânticos), adicionar as chaves de texto nos 7 arquivos de `messages/` e trocar o texto de sucesso de `Status.subscribe.success` para "enviamos um link de confirmação" em todos os idiomas. Verificar com `yarn --cwd packages/frontend test status && yarn --cwd packages/frontend type-check && yarn --cwd packages/frontend lint`
- [ ] 6.6 Revisão de segurança do grupo 6 (token em hash, sem enumeração, redirect sem open redirect, throttle). Verificar com a skill `security-review` (sem achado aberto)

## 7. IA com plano e cota (agente `backend`)

- [ ] 7.1 Testes vermelhos em `plan-access.service.spec.ts`: `assertCanGenerateAi` conta `AiGeneration` do mês corrente e lança 403 ao alcançar `maxAiGenerationsPerMonth`; mês anterior não conta; 6ª chamada em 60 s lança 429; sem assinatura ativa lança 403. Em `ai-content.service.spec.ts` (criar, SDK da Anthropic simulado): sucesso grava 1 `AiGeneration`; erro do provedor não grava; produto `PENDING` dá 404 sem chamar o provedor nem gastar cota; cota esgotada não chama o provedor. Em `content-templates.controller.spec.ts`: a rota usa `PlanFeatureGuard` e passa `user.userId` ao serviço; plano FREE dá 403. Verificar com `yarn --cwd packages/backend test plan-access ai-content content-templates` (os casos novos falham)
- [ ] 7.2 Implementar `PlanAccessService.assertCanGenerateAi(userId)` (constante `AI_MAX_GENERATIONS_PER_MINUTE = 5`, mesmo helper `startOfCurrentMonth`) e `recordAiGeneration(userId)`; `AiContentService.generatePersuasiveCopy(userId, productId)` chama a asserção antes do provedor e grava o uso depois do sucesso; `ContentTemplatesController.generateAiCopy` recebe `@CurrentUser()` e `@UseGuards(PlanFeatureGuard)`; `ContentModule` importa `PlanAccessModule` e declara `PlanFeatureGuard`. Verificar com `yarn --cwd packages/backend test plan-access ai-content content-templates && yarn --cwd packages/backend type-check`
- [ ] 7.3 Revisão de segurança do grupo 7 (custo da chave da plataforma, bypass de cota, contagem por usuário). Verificar com a skill `security-review` (sem achado aberto)

## 8. Fechamento

- [ ] 8.1 Suíte completa e lint sem reescrever arquivos. Verificar com `yarn --cwd packages/backend test && yarn --cwd packages/backend type-check && yarn --cwd packages/backend lint:check && yarn --cwd packages/frontend test`
- [ ] 8.2 Documentar `ANALYTICS_LOG_RETENTION_DAYS` e a dependência de `FRONTEND_URL` para os links de status em `docs/ENVIRONMENT_VARIABLES.md` e `packages/backend/.env.example`. Verificar com `grep -n ANALYTICS_LOG_RETENTION_DAYS docs/ENVIRONMENT_VARIABLES.md packages/backend/.env.example`

## Workflow follow-up

`qa` valida pela API, de ponta a ponta: `GET /products?limit=100000000` dá 400 e `?limit=50` dá 200; dez `GET /products/<id>` do mesmo IP somam 1 view; produto `PENDING` dá 404; `POST /status/subscribe` repetido envia 1 e-mail e só `confirm` ativa a inscrição; `GET /status/unsubscribe?token=...` não cancela; 100 chamadas a `/status` em 1 s geram 1 conexão Redis; usuário FREE recebe 403 em `ai-generate` e usuário PRO recebe 429 na sexta chamada no minuto. Análise do `devops`: Redis obrigatório (já é) e `FRONTEND_URL` correto em produção; `prisma migrate deploy` no deploy; ordem frontend antes do backend (grupo 1). Arquivar a change só após a revisão (`openspec archive`).
