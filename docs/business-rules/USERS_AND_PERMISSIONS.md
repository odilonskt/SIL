# Usuários, papéis e dono dos dados (BR-USER)

Quem pode fazer o quê: papéis, isolamento entre usuários, desativação de conta, chaves de API, notificações e suporte.
Login e sessão: [AUTHENTICATION.md](AUTHENTICATION.md). Rotas por chave: [../PUBLIC_API.md](../PUBLIC_API.md).
Contrato de escrita escopada: `openspec/specs/owned-resource-writes/spec.md`.

Código: `auth/guards/roles.guard.ts`, `shared/prisma/owned-write.ts`, `modules/users/`, `modules/api-keys/`,
`modules/notifications/`, `modules/support/`, `modules/feedback/`. Modelos: `User`, `ApiKey`, `ApiKeyRequestLog`,
`Notification`, `SupportTicket`, `AuditLog` (`prisma/schema.prisma:10-56,159-197,441-454,487-517`).

## Papéis

`USER`, `ADMIN`, `SUPPORT`, `ANALYST` (`prisma/schema.prisma:675-680`). Sem hierarquia nem permissões finas (#221,
#223).

| Papel | O que só ele faz (verificado nos controllers) |
|---|---|
| ADMIN | Alterar usuário; produtos (criar, editar, aprovar, rejeitar, arquivar); categorias; cupons; incidentes e avisos de status; aviso de novos termos; listar todas as conexões |
| ADMIN ou SUPPORT | Listar usuários; ver e responder todos os chamados |
| ADMIN ou ANALYST | Painel admin de métricas; logs de posts de todos os usuários (com e-mail do dono) |

## Regras críticas (forma completa)

### BR-USER-001 — Papel é sempre lido do banco no servidor

- **Domínio:** Usuários · **Tipo:** técnica (segurança) · **Status:** implementada · **Prioridade:** P0
- **Descrição:** `RolesGuard` busca o papel do usuário no banco a cada checagem e ignora o papel gravado no JWT; papel
  nunca vem do cliente.
- **Objetivo de negócio:** rebaixar um admin tem efeito imediato.
- **Fluxos alternativos:** usuário inexistente ou papel não permitido → 403.
- **Impacto na API:** toda rota com `@Roles`.
- **Evidência:** `auth/guards/roles.guard.ts:27-38`; troca de papel também apaga as sessões do alvo
  (`users/users.service.ts:63-71`).
- **Cenários de teste:** existentes `roles.guard.spec.ts:38-82`. Falta: e2e de USER chamando cada rota admin → 403.

### BR-USER-002 — Usuário só lê e altera os próprios recursos

- **Domínio:** Usuários · **Tipo:** técnica (segurança) · **Status:** parcial · **Prioridade:** P0
- **Descrição:** todo recurso do usuário é filtrado por `userId` vindo do token; escrita usa `updateOwned`/`deleteOwned`
  (um `updateMany`/`deleteMany` com `{id, userId}` que exige exatamente 1 linha, senão 404).
- **Objetivo de negócio:** isolamento entre clientes.
- **Onde já vale:** campanhas, templates, assinaturas de canal, conexões (módulo A), links, métricas.
- **Lacunas:** ainda leem e depois escrevem por `id` (sem atomicidade da spec): `notifications.service.ts:47-60`,
  `api-keys.service.ts:58-71`, `social-connections/social-connections.service.ts:35-52,131-143`. Risco prático baixo,
  mas fora do contrato.
- **Impacto no banco:** nenhum.
- **Evidência:** `shared/prisma/owned-write.ts:26-44`.
- **Cenários de teste:** existentes `owned-write.spec.ts:5-72`. Faltam: os três serviços acima com id alheio → 404.

### BR-USER-003 — Resposta da API nunca carrega dado de outro usuário nem segredo

- **Domínio:** Usuários · **Tipo:** técnica (privacidade) · **Status:** parcial · **Prioridade:** P0 ·
  Change `fix-cross-user-data-exposure` (#35) implementada; falta só o item 4, que é do módulo `/social-connections`
  (change `add-specs-for-untested-modules`, #13)
- **Descrição:** respostas só trazem campos do próprio usuário e nunca a credencial de canal, mesmo cifrada.
- **Vazamentos verificados** (1, 2, 3 e 5 corrigidos pela #35; o texto original fica como histórico):
  1. ~~Detalhe de campanha inclui `connection: true` e `affiliateLinks: true` de todos os usuários do produto.~~
     Agora `campaignInclude(userId, ...)` usa `select` (conexão sem credencial) e `affiliateLinks` com
     `where: { userId }` (`campaigns/campaigns.service.ts`). A credencial é lida só para publicar, por consulta
     escopada pelo dono e antes de gravar o post (`getOwnedConnectionForPublish`).
  2. ~~`GET /public-api/products/random` devolve o link de outro usuário (BR-LINK-006).~~ Agora filtra por
     `request.apiKeyUserId`.
  3. ~~`GET /products/:id` (público) inclui `likes` com `userId`.~~ Agora só `_count.likes`; as rotas públicas
     de produto usam allowlist (`PUBLIC_PRODUCT_SELECT`) e o feedback traz o produto mínimo (`id`, `name`) e só de
     produto `APPROVED`.
  4. Módulo `/social-connections` devolve a credencial cifrada (BR-CHAN-002). **Aberto.**
  5. ~~Logs admin mostram o e-mail do dono ao ANALYST; feed público mostra o nome do autor.~~ O e-mail só vai para
     ADMIN (o papel é relido do banco por `findAllLogsForAdmin`, não vem do JWT) e o feed público perdeu o `user`.
- **Impacto no banco:** nenhum; muda `select`/`include`.
- **Impacto na API:** campanhas, produtos, API pública, logs admin, feed público; as respostas só perdem campos.
- **Testes:** `modules/response-leaks.spec.ts` (banco em memória que respeita `where`/`select`/`include`; falha se
  achar `credential`, `suggestedByUserId` ou link de outro usuário) e os specs de cada serviço. Sem teste com banco real.

### BR-USER-004 — Conta desativada perde todo acesso

- **Domínio:** Usuários · **Tipo:** técnica (segurança) · **Status:** implementada · **Prioridade:** P0 ·
  change `enforce-account-deactivation`
- **Descrição:** `isActive = false` impede login (senha, 2FA, OAuth, reset), invalida sessões e chaves de API.
- **Comportamento atual:** login, 2FA e OAuth respondem 401 `Credenciais inválidas`; o reset responde como token
  inválido; a sessão só vale com a conta ativa; a chave de API responde como revogada. Desativar revoga sessões e
  chaves numa transação; reativar **não** devolve as chaves. Nos bots do Telegram e do Discord a conta desativada
  conta como não vinculada e não conecta canal. Login social recusado não vincula, não manda e-mail nem audita
  `LOGIN`, e link de vínculo emitido antes não zera senha nem 2FA. Os monitores de ofertas dela não rodam (agendador,
  escuta de grupo e varredura).
- **Ator:** ADMIN desativa; usuário desativado tenta acessar.
- **Impacto no banco:** nenhum novo campo.
- **Impacto na API:** login, callbacks OAuth, `2fa/login`, `reset-password`, toda rota JWT, `public-api/*`, bots.
- **Evidência:** `auth/auth.service.ts`; `api-keys/guards/api-key.guard.ts`; `users/users.service.ts`;
  `automation/social-connections.service.ts` (`connectViaPlatformBot`).
- **Cenários de teste:** `auth/auth.service.deactivated.spec.ts`, `api-keys/guards/api-key.guard.deactivated.spec.ts`,
  `users/users.service.spec.ts`. Falta a verificação contra o backend rodando (tarefa 3.1 da change).

### BR-USER-005 — Chave de API é segredo mostrado uma vez

- **Domínio:** Usuários · **Tipo:** técnica · **Status:** parcial · **Prioridade:** P0
- **Descrição:** chave `ak_live_` + 24 bytes aleatórios, gravada só como SHA-256 (busca por hash único), exibida uma
  vez; aceita só no cabeçalho `X-API-Key`; mesma 401 para inexistente, revogada ou vencida; criar e revogar geram
  auditoria; 60/min por chave.
- **Lacunas:** sem limite de chaves por usuário (a cota mensal é da conta); aceita `expiresAt` no passado;
  sem escopos; requisições recusadas também contam na cota; log de uso escrito sem esperar (rajadas passam da cota);
  ignora vencimento da assinatura (BR-PAY-015). Change
  `harden-api-keys-and-pii-retention` não implementada.
- **Impacto no banco:** `ApiKey(keyHash @unique)`, `ApiKeyRequestLog` (IP guardado sem prazo).
- **Impacto na API:** `POST/GET/DELETE /api-keys`, `public-api/*`.
- **Evidência:** `api-keys/utils/hash-api-key.ts:12,26`; `api-keys/api-keys.service.ts:30-78`;
  `api-keys/guards/api-key.guard.ts:30-100`; `guards/api-key-throttler.guard.ts:29-30`.
- **Cenários de teste:** existentes `public-api.http.spec.ts:200-401`. Faltam: chave criada com `expiresAt` passado →
  400; 11ª chave → 403 (se houver teto).

## Demais regras (forma compacta)

| ID | Nome | Status | Prior. | Regra / comportamento | Evidência | Testes |
|---|---|---|---|---|---|---|
| BR-USER-010 | Escrita pela chave de API (MCP) | implementada | P0 | **Decisão do dono, 2026-12-30.** A chave nasce só de leitura; na criação a pessoa pode permitir **rascunho** (aprovação no painel) ou **publicar sem aprovação**. Só o link de afiliado da própria pessoa entra no texto; WhatsApp em grupos e feed do SIL aceitam só rascunho; mesmo texto e canais em 24 h devolvem o mesmo post; no máximo 20 rascunhos de IA em aberto; valem automação no plano, cota, repetição, intervalo e teto por canal, também ao aprovar o rascunho | `composer/public-posts.service.ts`; `composer/own-link-only.ts`; `automation/sales-posts.service.ts` | `composer/public-posts.spec.ts` |
| BR-USER-006 | Admin altera usuário | implementada | P1 | Só ADMIN; não altera a própria conta; troca de papel ou desativação apaga sessões; auditoria `USER_ROLE_CHANGED`, `USER_ACTIVATED`, `USER_DEACTIVATED` | `users/users.service.ts:49-87` | sem teste |
| BR-USER-007 | Listar usuários | implementada | P2 | ADMIN/SUPPORT; `limit` ≤ 50; busca por nome ou e-mail | `users/users.controller.ts:18`; `users/dto/find-users-query.dto.ts:15` | sem teste |
| BR-USER-008 | Notificações | implementada | P3 | Escopadas por `userId`; últimas 50; marcar uma ou todas como lidas | `notifications/notifications.service.ts:36-60` | sem teste |
| BR-USER-009 | Chamados de suporte | implementada | P2 | Usuário vê só os seus; ADMIN/SUPPORT veem todos com nome e e-mail e respondem; notificação, auditoria e e-mail | `support/support.service.ts:65-73` | `support.mail-failure.qa.spec.ts:9` (`it.failing` sobre falha que o `MailService` real nunca lança) |
| BR-USER-010 | Feedback de produto (legado) | implementada | P3 | Um por usuário e produto; nota 1-5; só o autor edita; autor ou ADMIN exclui. Herança do app antigo | `feedback/feedback.service.ts:39,198` | `feedback.service.spec.ts:61-167` |
| BR-USER-011 | Hierarquia de papéis e conta compartilhada | ausente | P3 | Sem IAM nem delegação (#221, #223, #190) | — | — |

## Dúvidas para decisão humana

- SUPPORT deve ver o e-mail dos usuários? ANALYST deve ver o e-mail do dono nos logs?
- O módulo de feedback (do app antigo) continua no produto? Ele alimenta a nota usada na escolha de ofertas
  (BR-CAMP-013).
- Quantas chaves de API por usuário? Cota por usuário ou por chave? Escopos?
