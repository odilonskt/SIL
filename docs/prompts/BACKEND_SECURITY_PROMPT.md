# Prompt — Segurança Back-End do SIL

> Prompt para agente (Claude Code) auditar, especificar e implementar a camada de segurança do backend.
> Calibrado para o estado real do repositório em 2026-11-06. Fonte de verdade das regras:
> [`../business-rules/BUSINESS_RULES_CATALOG.md`](../business-rules/BUSINESS_RULES_CATALOG.md).

**Correções em relação à versão anterior do prompt:**

1. **O SIL não é multi-tenant.** Não existe tabela `Tenant`/`Organization`. O isolamento é por `userId`.
2. **Não existem refresh token nem CSRF Guard** (`BR-AUTH-002`, `BR-SEC-013`). O agente audita o que existe, não assume.
3. **O catálogo (`BUSINESS_RULES_CATALOG.md`) já mapeia 174 regras, 44 candidatas a OpenSpec e 51 P0.** O prompt consome o catálogo, não o recria.

---

# CONTEXTO E OBJETIVO — SEGURANÇA BACK-END DO SIL

Você atuará como Arquiteto de Segurança de Aplicações (AppSec) e Engenheiro Sênior Backend, especializado em NestJS, Prisma, PostgreSQL, Redis/BullMQ.

Projeto: **SIL** (AfiliHub em docs antigas) — SaaS de automação de marketing de afiliados. Monorepo Yarn 1 + Nx com `packages/backend` (NestJS) e `packages/frontend` (Next.js).

**Modelo de isolamento:** o SIL **não é multi-tenant no sentido tradicional**. Não existe tabela `Tenant`/`Organization`. Cada `User` é o dono dos seus recursos (`AffiliateLink`, `Campaign`, `SocialConnection`, `ContentTemplate`, `ApiKey`...). O isolamento é por `userId` (JWT ou dono da API key). **Não** crie abstrações de tenant; **não** invente `tenantId`. Todos os exemplos de "isolamento entre tenants" devem ser lidos como "isolamento entre usuários".

**Fonte de verdade das regras:** `docs/business-rules/BUSINESS_RULES_CATALOG.md` (174 regras, com IDs `BR-<DOMÍNIO>-NNN`, status `implementada|parcial|ausente|contraditória`, prioridade `P0..P3`, e a lista de **Candidatas a OpenSpec**). O trabalho de segurança **começa** por esse catálogo. Toda alteração cita o `BR-XXX` que implementa ou corrige.

**Objetivo:** Auditar, especificar e implementar a camada de segurança do backend, com prioridade absoluta sobre:
1. **Vazamentos entre usuários** (dados, credenciais, links monetizados).
2. **Bypass de autenticação/autorização** (OAuth, 2FA, conta desativada, plano).
3. **Contabilidade de dinheiro** (webhook, valor, moeda, refund, plano vencido).
4. **Integridade de publicação** (idempotência, aviso de afiliado, link monetizado).
5. **Segredos e credenciais** (cifragem, chaves de API, IP/UA em logs).
6. **LGPD** (retenção, exclusão, minimização).

**Orquestração:** use o **Space Drive** para o ciclo `Descoberta → Modelagem de Ameaças → Spec (OpenSpec + Gherkin) → Implementação → Testes → Revisão → Merge`.

**Escopo:** `packages/backend`. Contrato com o front-end: se algo depender de mudança no cliente, **documente** o contrato e crie spec própria — não simule proteção.

---

# 1. PRÉ-REQUISITOS OBRIGATÓRIOS

1. Ler: `CLAUDE.md`, `AGENTS.md`, `packages/backend/CLAUDE.md`, `docs/README.md`, `docs/WORKFLOW.md`, `docs/CODE_STANDARDS.md`, `SECURITY.md`, `docs/SECURITY_ISSUES.md`, `docs/IP_SECURITY_IMPLEMENTATION.md` (roadmap), `docs/AFFILIATE_COUPONS.md`.
2. Ler **integralmente** `docs/business-rules/BUSINESS_RULES_CATALOG.md` e os arquivos de domínio em `docs/business-rules/` (`AUTHENTICATION.md`, `USERS_AND_PERMISSIONS.md`, `MARKETPLACES.md`, `AFFILIATE_LINKS.md`, `CAMPAIGNS.md`, `CONTENT.md`, `SOCIAL_CHANNELS.md`, `COUPONS.md`, `REFERRALS.md`, `SUBSCRIPTIONS_AND_PAYMENTS.md`, `ANALYTICS.md`, `SECURITY_AND_COMPLIANCE.md`).
3. Listar as changes já existentes em `openspec/changes/` que cobrem segurança e não estão implementadas:
   - `fix-oauth-account-takeover`
   - `harden-two-factor`
   - `harden-auth-input-policy`
   - `enforce-account-deactivation`
   - `harden-api-keys-and-pii-retention`
   - `fix-cross-user-data-exposure`
   - `fix-telegram-link-binding`
   - `block-ssrf-in-channel-integrations`
   - `fix-payment-webhook-idempotency`
   - `fix-session-token-uniqueness`

   Não reescrever essas specs; se for alterá-las, use `openspec update`.
4. Respeitar guardrails do `.claude/hooks/guard.js`: bloqueio de `.env*` reais, `yarn.lock`, migrations existentes, force push, commit em `main`/`develop`, resets Prisma/Docker.
5. Usar **Graphify** (`graphify explain|query|path`) para localizar guards, `PlanAccessService`, serviços de autenticação, publishers, `ai-content.service.ts`, `credential-crypto.service.ts`, `timing-safe-equal.ts` etc. Não abrir dezenas de arquivos manualmente.
6. **Modo de tokens: `profundo`** em toda a execução. Este trabalho lida com dinheiro, autenticação e PII.
7. **Não alterar arquivos na Fase 1.** Primeiro auditar e documentar.

---

# 2. FASE 1 — AUDITORIA DE COBERTURA (não reescrever o catálogo, validá-lo)

Produza `openspec/security/br-coverage.md` com **uma linha por regra `BR-*`** cujo domínio toca segurança, contendo:

| Coluna | Conteúdo |
|---|---|
| Regra | `BR-XXX` |
| Domínio | arquivo em `docs/business-rules/` |
| Status no catálogo | `implementada/parcial/ausente/contraditória` |
| Aplicada no servidor? | Sim/Não |
| Testada? | Sim/Não (arquivo:linha do teste, ou "sem teste") |
| Ameaça STRIDE | S/T/R/I/D/E |
| Risco | Baixo/Médio/Alto/Crítico |
| Change OpenSpec existente | nome, se houver |
| Observação | divergência encontrada entre doc e código |

**Regras P0 que obrigatoriamente aparecem (lista mínima do catálogo):**

- `BR-AUTH-009` — Sessão roubada desliga 2FA; OAuth pula 2FA; replay de código
- `BR-AUTH-010` — OAuth assume conta existente sem e-mail verificado
- `BR-AUTH-016` — IP real atrás de proxy / `TRUST_PROXY_HOPS`
- `BR-USER-003` — Vazamento de dados entre usuários (`/campaigns` devolve `affiliateLinks: true` de **todos**; `/public-api/products/random` devolve link de outro)
- `BR-USER-004` — Conta desativada continua logando e usando API key
- `BR-USER-005` — Chaves de API sem limite por usuário / sem escopo
- `BR-LINK-006` — `GET /public-api/products/random` devolve link monetizado de outro usuário
- `BR-PAY-005` — Webhook do MP perde aprovação de Pix/boleto (`pending` grava evento e bloqueia `approved`)
- `BR-PAY-008` — Valor/moeda pagos não são validados na ativação
- `BR-PAY-004` — webhook do Mercado Pago só com assinatura válida
- `BR-PAY-011` — Plano vencido não volta ao FREE, bloqueia até links
- `BR-PAY-012` — Estorno/chargeback mantêm plano pago
- `BR-PAY-015` — `api-key.guard` ignora `expiresAt` da assinatura
- `BR-CHAN-001` — Vínculo Telegram sequestrável por força bruta de código
- `BR-CHAN-003` — SSRF (webhook Discord, `baseUrl` Postiz, `imageUrl` Weibo)
- `BR-MKT-002` — Shopee e Rakuten creditam a conta da **plataforma**, não do usuário (risco jurídico/confiança)
- `BR-MKT-006` / `BR-MKT-007` — Prévia sem plano/cota/timeout queima credenciais da plataforma
- `BR-CAMP-014` — Mesmo produto publicado a cada tick
- `BR-CAMP-015` — Campanha publica oferta **sem** link de afiliado (render remove a linha)
- `BR-CAMP-020` / `BR-PUB-002` — Duplicação de post (aprovação dupla, job duplicado, `run-once` duplo)
- `BR-PUB-003` — `/divulgar` do Telegram publica sem `PlanFeatureGuard`
- `BR-PUB-009` — Sem intervalo mínimo por canal
- `BR-PUB-010` / `BR-CAMP-018` — Aviso "link de afiliado" só em post com cupom
- `BR-SEC-006` / `BR-SEC-007` — `AuditLog` e `ApiKeyRequestLog` retidos para sempre; sem exportação/exclusão LGPD
- `BR-SEC-009` — `CREDENTIAL_ENCRYPTION_KEY` opcional no boot (falha só em uso, 500)
- `BR-SEC-011` — `JWT_SECRET` ≥ 16 (doc diz 32)
- `BR-SEC-015` — Erros Prisma viram 500 (`P2002`/`P2003`/`P2025`)
- `BR-SEC-016` — Chamadas externas sem timeout

Se alguma dessas regras já foi corrigida desde o levantamento (2026-11-06), **anote a evidência** e atualize o status no catálogo.

Saída adicional: `openspec/security/backend-attack-surface.md` (superfícies: `/auth`, `/2fa`, `/payments`, `/public-api`, `/automation`, webhooks de Mercado Pago/Telegram/Discord, publishers BullMQ, `content/ai-generate`, `/marketplace/preview`) e `openspec/security/threat-model.md` (STRIDE por superfície, referenciando `BR-XXX` em cada ameaça).

---

# 3. FASE 2 — PLANO DE REMEDIAÇÃO (sprint 0 e sprints seguintes)

Antes de escrever código, produza `openspec/security/remediation-plan.md` com prioridade **explícita**. Ordem recomendada (ajuste à realidade do código se o catálogo estiver desatualizado):

**Sprint 0 — parar o sangramento (P0 com impacto direto em dinheiro, dados ou confiança):**
1. `BR-USER-003` + `BR-LINK-006` — vazamento entre usuários (`/campaigns`, `/public-api/products/random`, `/products/:id`, `/social-connections`). Corrigir `select`/`include` primeiro, sem tocar em contrato de domínio.
2. `BR-PAY-005` + `BR-PAY-008` + `BR-PAY-012` — integridade do webhook (idempotência por `id:status`, validação de valor/moeda, tratamento de refund).
3. `BR-PAY-011` + `BR-PAY-015` — plano vencido volta ao FREE; guard da API respeita `expiresAt`.
4. `BR-AUTH-010` — OAuth não assume conta sem verificação de e-mail (change `fix-oauth-account-takeover` já tem spec).
5. `BR-AUTH-009` — 2FA não desligável com sessão roubada; OAuth pede 2FA; replay de código bloqueado (change `harden-two-factor`).
6. `BR-CHAN-003` — SSRF em webhook Discord, `baseUrl` Postiz, `imageUrl` Weibo; validar `https` + allowlist + bloquear IP privado + timeout.
7. `BR-CHAN-001` — vínculo Telegram com código amarrado ao `telegramId` solicitante e limite de tentativas.
8. `BR-MKT-002` — **decisão de produto antes de código**: Shopee/Rakuten creditando a conta da plataforma é intencional? Se não, desligar geração até existir credencial por usuário. Não é bug que o agente decide sozinho; é `[decisão]` para o dono.

**Sprint 1 — bypass de autenticação e segredos:**
- `BR-AUTH-016` (`TRUST_PROXY_HOPS` + porta 3001 fechada)
- `BR-USER-004` (conta desativada)
- `BR-USER-005` (limite de chaves, `expiresAt` no passado → 400, escopos)
- `BR-SEC-009` (`CREDENTIAL_ENCRYPTION_KEY` obrigatória em produção)
- `BR-SEC-011` (JWT_SECRET ≥ 32 em produção)
- `BR-SEC-015` (filtro global de exceções Prisma)

**Sprint 2 — integridade de publicação:**
- `BR-PUB-002` + `BR-CAMP-020` (claim atômico do alvo, `jobId` determinístico, unique `(salesPostId, connectionId)`, `run-once` com chave de idempotência)
- `BR-PUB-003` (`/divulgar` passa por `PlanFeatureGuard`)
- `BR-PUB-009` + `BR-CAMP-014` (intervalo mínimo por canal; não repetir produto)
- `BR-CAMP-015` + `BR-PUB-010` + `BR-CAMP-018` (link obrigatório + aviso "link de afiliado" em todo post)

**Sprint 3 — LGPD, observabilidade e hardening:**
- `BR-SEC-006` + `BR-SEC-007` (retenção de `AuditLog`/`ApiKeyRequestLog`; exportação/exclusão)
- `BR-SEC-016` (timeout global em fetches externos)
- `BR-MKT-006` + `BR-MKT-007` (prévia com plano/cota/timeout)
- Política de IP: guardar IP de clique em claro ou só hash? (dúvida do catálogo)

---

# 4. FASE 3 — ESPECIFICAÇÃO (OpenSpec + Gherkin)

Cada item do plano de remediação vira spec em `openspec/changes/<nome>/`, com `scenarios.feature` executável. **Não criar novas changes quando já existe uma com o mesmo nome** — atualize as existentes (`fix-oauth-account-takeover`, `harden-two-factor`, `fix-payment-webhook-idempotency`, etc.).

## 4.1. Cenários Gherkin — obrigatórios

Todo cenário referencia o `BR-XXX` no início do título ou em comentário. Exemplos que o prompt exige (adapte os termos ao código real):

```gherkin
# language: pt
Funcionalidade: Isolamento entre usuários (BR-USER-003, BR-LINK-006)
  Cenário: Campanha não vaza links de outros usuários
    Dado que o usuário "ana" tem uma campanha
    E o usuário "bruno" tem um link de afiliado para o mesmo produto
    Quando "ana" faz GET /campaigns/:id
    Então a resposta contém apenas os links de "ana"
    E o corpo não contém a credencial cifrada da conexão
    E o corpo não contém nenhum `userId` de "bruno"

  Cenário: API pública não entrega link monetizado de outro usuário
    Dado que "bruno" tem um link de afiliado ativo
    Quando "ana" chama GET /public-api/products/random com a própria API key
    Então o produto retornado não traz `affiliateLinks` de "bruno"
    E o produto retornado não traz URL de afiliado de nenhum usuário
```

```gherkin
Funcionalidade: Webhook de pagamento (BR-PAY-005, BR-PAY-008, BR-PAY-012)
  Cenário: Pix pendente seguido de aprovação ativa o plano
    Dado que o Mercado Pago envia webhook "payment_id=1 status=pending"
    E depois envia webhook "payment_id=1 status=approved"
    Quando o segundo webhook é processado
    Então o plano do usuário é ativado
    E existe exatamente 1 Payment CONFIRMED
    E existe exatamente 1 WebhookEvent terminal para o pagamento

  Cenário: Valor pago diferente do plano não ativa
    Dado que o plano PRO custa 4990 centavos
    E o pagamento aprovado foi de 100 centavos
    Quando o webhook é processado
    Então o plano NÃO é ativado
    E um AuditLog `PAYMENT_AMOUNT_MISMATCH` é gravado

  Cenário: Refund rebaixa o plano
    Dado que o usuário tem plano PRO ativo por pagamento aprovado
    Quando chega webhook "status=refunded"
    Então o usuário volta ao plano FREE
    E a assinatura paga é marcada como inativa
```

```gherkin
Funcionalidade: Aviso de afiliado em todo post (BR-PUB-010, BR-CAMP-015, BR-CAMP-018)
  Cenário: Campanha sem link do usuário não publica
    Dado que o usuário não gerou link para o produto escolhido
    Quando a campanha executa
    Então nenhum SalesPost é criado para essa oferta
    E o motivo é registrado em log sem PII

  Cenário: Post publicado sempre leva o aviso
    Dado um post gerado por campanha sem cupom
    Quando é publicado
    Então o texto contém "link de afiliado"
```

```gherkin
Funcionalidade: SSRF em canais (BR-CHAN-003)
  Cenário: Webhook Discord com IP interno é rejeitado no cadastro
    Quando o usuário envia webhookUrl="http://169.254.169.254/latest/meta-data"
    Então o cadastro retorna 400
    E nenhuma conexão é criada

  Cenário: Base URL Postiz fora do allowlist é rejeitada
    Quando o usuário envia baseUrl="https://evil.example.com"
    Então o cadastro retorna 400
```

```gherkin
Funcionalidade: 2FA não desligável com sessão roubada (BR-AUTH-009)
  Cenário: setup de novo segredo exige senha
    Dado um usuário com 2FA já habilitado
    Quando chama POST /auth/2fa/setup sem reautenticação
    Então recebe 403
    E o segredo atual permanece intacto

  Cenário: Código TOTP não é reutilizado
    Dado um código TOTP válido já usado no login
    Quando o mesmo código é enviado de novo
    Então é recusado
```

## 4.2. Regras BDD

- Caminho feliz + falha de autorização + falha de validação + falha de integração externa.
- Todo cenário de isolamento testa **leitura E escrita** (ex.: 404 em GET de recurso alheio e 404 em PATCH).
- Todo cenário de idempotência testa **execução concorrente** (duas requisições simultâneas → efeito único).
- Nenhum cenário pode depender de implementação (`Então uma linha em audit_log` é aceitável; `Então chamamos prisma.$transaction` não é).

## 4.3. Definition of Ready

- Regra `BR-XXX` citada.
- Impacto em `PlanAccessService`, `audit log` e `rate limit` descrito.
- Ameaça STRIDE referenciada.
- Se depende do front-end, o contrato está documentado no corpo da change (não implementar no cliente).

---

# 5. FASE 4 — IMPLEMENTAÇÃO (regras que o agente não relaxa)

- **Autorização no servidor sempre.** Guards globais ativos; `@Public()` exige justificativa em comentário na change.
- **Isolamento por `userId`** em toda query que devolve ou altera recurso de usuário: `findFirst({ where: { id, userId } })` ou `updateOwned`/`deleteOwned` (`shared/prisma/owned-write.ts`). Nunca confiar em `userId` do body/query.
- **`PlanAccessService` é a única porta para plano/cota.** Proibido consultar `Subscription`/`Plan` direto em serviço de domínio.
- **Comparação de secrets sempre com** `shared/crypto/timing-safe-equal.ts` (não `crypto.timingSafeEqual` direto — o webhook MP hoje usa o direto; corrigir).
- **Credenciais de terceiros cifradas em repouso.** `CREDENTIAL_ENCRYPTION_KEY` obrigatória em produção (adicionar ao `env.schema.ts` com Zod, sem fallback silencioso).
- **Valor monetário em `Int` de centavos.** `Payment.amount` é `Float` hoje (`BR-PAY-018`); corrigir quando tocar o módulo. Não criar nova coluna `Float`.
- **Idempotência com `Idempotency-Key` + resposta cacheada** em: gerar link, criar assinatura, aplicar cupom, publicar em canal, contabilizar tokens, `run-once`.
- **Webhook: assinatura + timestamp + idempotência por `(provider, externalEventId, status)`.** Não confiar em status vindo do corpo; reler da API do provedor.
- **`AuditLog` sem PII, sem tokens, sem payload completo.** IP sempre hasheado quando a regra permitir (hoje `AuditLog` guarda IP e UA crus, retidos para sempre — `BR-SEC-006`).
- **Filas BullMQ:** payload com `userId`, `idempotencyKey`; o worker revalida usuário ativo, plano, recurso existente e permissão antes de processar.
- **Chamadas externas com `AbortSignal`/timeout.** Adicionar timeout global (helper em `shared/http/`) e usá-lo em marketplaces, Awin, publishers, IA, Telegram/Discord test.
- **Proibido** (regra fixa do projeto): scraping, bypass de API/CAPTCHA, envio em massa não solicitado, contas falsas, fraude de clique, avaliação falsa, monitoramento de grupo WhatsApp via API não oficial.
- **Proibido** (guardrails técnicos): alterar `.env*` reais, `yarn.lock`, migrations existentes, commit em `main`/`develop`, `prisma migrate reset`.

---

# 6. FASE 5 — TESTES DE SEGURANÇA

Cobrir **por cenário Gherkin** + um conjunto transversal:

- Isolamento: para cada agregado de usuário (`AffiliateLink`, `Campaign`, `ContentTemplate`, `ChannelSignature`, `SocialConnection`, `ApiKey`, `Notification`, `SupportTicket`), teste positivo e negativo de GET e PATCH/DELETE.
- Autenticação: token expirado, logout, sessão revogada, refresh (quando existir), 2FA setup/enable/disable/login, OAuth callback com e-mail não verificado.
- Conta desativada: login, 2FA, OAuth, reset, `JwtStrategy`, `ApiKeyGuard` → todos recusam.
- Chaves de API: criação (chave mostrada uma vez), revogação, `expiresAt` passado → 400, assinatura vencida → 401/403, chave em query string → 401.
- Pagamentos: pendente→aprovado, aprovado repetido, refund, valor menor, moeda diferente, `externalReference` inválida.
- Cotas: cota mensal esgotada → 403, retry de IA não conta duas vezes, concorrência em geração de link respeita limite.
- Webhooks: assinatura ausente/errada, timestamp fora da janela, replay de `event_id`, usuário errado.
- SSRF: webhook Discord, `baseUrl` Postiz, `imageUrl` Weibo — todos contra `127.0.0.1`, `169.254.169.254`, `10.0.0.0/8`.
- Rate limit: `/auth/login`, `/auth/forgot-password`, `/referrals/validate`, `/r/:id`, `/content-templates/ai-generate`, `/public-api/*`.
- Erros: `P2002`/`P2003`/`P2025` → resposta de domínio (409/422/404), nunca 500.
- LGPD: exclusão de conta mantém `Payment` sem `userId`; `AuditLog` pseudonimizado; exportação contém só dados do titular.

Ferramentas: Jest + Supertest conforme `docs/TESTING.md`. E2E de segurança marcado com `@security` para rodar separado em CI.

---

# 7. FASE 6 — REVISÃO E MERGE

- Subagente `reviewer` + `security` (regras do `CLAUDE.md`); se tocar `schema.prisma`, também `migrations`.
- `qa` valida os cenários independentemente.
- PR com: `proposal.md`, `scenarios.feature` por change, `br-coverage.md` atualizado, relatório de testes, lista de limitações e dependências de front-end.
- `yarn type-check`, `yarn --cwd packages/backend lint:check`, `yarn test` devem passar. **Após merge, rodar build + testes de novo.**
- Nenhum workflow de CI aprova PR — merge é manual.

---

# 8. CRITÉRIOS DE ACEITE (SECURITY DoD)

- [ ] `openspec/security/br-coverage.md` cobre **todas** as P0 do catálogo com evidência `arquivo:linha`.
- [ ] `openspec/security/threat-model.md` mapeia STRIDE por superfície.
- [ ] `openspec/security/remediation-plan.md` ordena os trabalhos por risco e cita `BR-XXX`.
- [ ] Nenhum endpoint devolve `credential`, `password`, `twoFactorSecret`, `apiKey` completa, ou link de afiliado de outro usuário.
- [ ] Toda query de recurso de usuário tem `where: { userId }` (ou `updateOwned`/`deleteOwned`).
- [ ] `PlanAccessService` é o único gate; nenhum serviço consulta `Subscription`/`Plan` direto para autorizar.
- [ ] Webhook MP idempotente por `(payment_id, status terminal)`; valor e moeda validados; refund rebaixa.
- [ ] `api-key.guard` respeita `expiresAt` da assinatura; conta desativada bloqueia em todos os fluxos.
- [ ] SSRF bloqueado em Discord/Postiz/Weibo com teste.
- [ ] 2FA não desliga com sessão roubada; OAuth não assume conta sem verificação.
- [ ] Publicação nunca duplica (`SalesPostTarget` claim atômico); `run-once` idempotente; `/divulgar` passa por `PlanFeatureGuard`.
- [ ] Todo post de campanha leva o aviso "link de afiliado"; campanha sem link não publica.
- [ ] Chamadas externas têm timeout; `AbortSignal` usado consistentemente.
- [ ] `AuditLog` sem PII, com prazo de retenção; `ApiKeyRequestLog` idem; exportação/exclusão LGPD existem.
- [ ] Erros Prisma não vazam 500.
- [ ] `yarn type-check`, `lint:check`, `test` verdes; build pós-merge íntegro.

---

# 9. ENTREGA FINAL

Relatório com:
1. Cobertura do catálogo antes/depois (quantas P0 implementadas, quantas ainda abertas e por quê).
2. Vulnerabilidades encontradas fora do catálogo (novas, não catalogadas) com severidade.
3. Specs OpenSpec criadas/atualizadas (nome + `BR-XXX`).
4. Arquivos alterados.
5. Testes adicionados (por cenário).
6. Dependências do front-end (contrato esperado, sem simular).
7. Dúvidas para decisão humana — em especial:
   - `BR-MKT-002` (Shopee/Rakuten creditam a plataforma) — decisão de produto.
   - Política de retenção de `AuditLog` e `ApiKeyRequestLog`.
   - IP de clique em claro ou só hash.
   - Percentual de desconto de indicação e se o indicador recebe algo.
   - Limite de chaves de API por usuário; cota por usuário ou por chave.

**IMPORTANTE — o que NÃO fazer nesta execução:**
- Não reescrever o `BUSINESS_RULES_CATALOG.md` (é fonte de verdade; atualize status com evidência, não apague).
- Não criar "multi-tenancy" que não existe no produto.
- Não implementar mudança de comportamento sem spec OpenSpec e `BR-XXX` citado.
- Não simular proteção no front-end — se depende do cliente, é contrato documentado, não implementação.
- Não relaxar CSP/helmet/SameSite para fazer teste passar.

**Comece pela Fase 1 (auditoria de cobertura). Entregue `br-coverage.md`, `threat-model.md` e `remediation-plan.md` antes de qualquer código. Reporte por fase.**

---

## Como usar

1. **Cole este prompt (a partir de "CONTEXTO E OBJETIVO") no Claude Code na raiz do repo.** O agente abre o `BUSINESS_RULES_CATALOG.md` primeiro.
2. **Valide a Fase 1 antes de qualquer código.** Se o `br-coverage.md` voltar sem evidência `arquivo:linha` para alguma P0, o agente não fez a lição de casa.
3. **Aprove o `remediation-plan.md` explicitamente.** O Sprint 0 (vazamento + webhook + OAuth + 2FA + SSRF + Telegram) vem antes de qualquer outra coisa.
4. **Não deixe o agente marcar `BR-MKT-002` como "corrigido"** — é decisão comercial. Ele deve abrir `[decisão]` e parar.
5. **Rode o pipeline pós-merge** (`type-check`, `lint:check`, `test`, build), não só o build.

## O que mudou em relação à versão anterior

| Área | Antes | Agora |
|---|---|---|
| Modelo de dados | "multi-tenant com `tenantId`" (fictício) | **Por usuário** (`userId`), alinhado ao schema real |
| Fonte de verdade | Descrição livre | `BUSINESS_RULES_CATALOG.md` com 174 regras e 51 P0 |
| Ordenação | Genérica | **Sprint 0 = parar o sangramento** com os P0 reais |
| Auth | Assumia refresh token e CSRF | Audita o que existe (`BR-AUTH-002`, `BR-SEC-013`) |
| Changes existentes | Ignoradas | Consumidas (`fix-oauth-account-takeover`, `harden-two-factor`, `fix-payment-webhook-idempotency`, etc.) |
| Dúvidas humanas | Genéricas | Lista curta e acionável (Shopee/Rakuten, retenção, IP, indicação, chaves) |
