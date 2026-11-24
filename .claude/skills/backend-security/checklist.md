# Checklist de segurança do backend SIL

Markdown puro, usável por qualquer ferramenta (Claude Code, Codex, Cursor, Copilot) ou por revisão humana. Leia só a
seção da superfície que o diff toca. Caminhos a partir de `packages/backend/src/`. `BR-XXX` = regra em
`docs/business-rules/BUSINESS_RULES_CATALOG.md` (detalhe no arquivo do domínio). Classificação e formato de saída:
`SKILL.md` desta pasta.

## 1. Autenticação e sessão
Onde: `modules/auth/` (`strategies/jwt.strategy.ts`, `two-factor.service.ts`, `auth.service.ts`), `app.module.ts`.

- [ ] Rota nova sem `@Public()` continua atrás do `JwtAuthGuard` global? `@Public()` novo tem motivo? (BR-AUTH-001)
- [ ] Sessão é JWT + linha em `Session`, cookie `httpOnly`; logout e troca de papel revogam a sessão? (BR-AUTH-002, BR-AUTH-014)
- [ ] `jwt.strategy.ts` recusa usuário inativo e sessão revogada? (BR-USER-004)
- [ ] Desligar ou trocar 2FA exige código válido, e o código não serve duas vezes? Login OAuth não pula 2FA? (BR-AUTH-009)
- [ ] OAuth só vincula a conta existente com e-mail verificado pelo provedor? (BR-AUTH-010)
- [ ] Login e "esqueci a senha" respondem igual para conta inexistente e senha errada? E-mail normalizado? (BR-AUTH-007, BR-AUTH-011, BR-AUTH-012)

## 2. Autorização e ownership
Onde: `modules/auth/guards/roles.guard.ts`, `modules/shared/prisma/owned-write.ts`, services do módulo tocado.

- [ ] Papel lido do banco pelo `RolesGuard`, nunca do token, body ou query? (BR-USER-001)
- [ ] Toda leitura de recurso do usuário tem `userId` no `where`? (BR-USER-002, BR-CAMP-005)
- [ ] Escrita usa `updateOwned`/`deleteOwned` (`shared/prisma/owned-write.ts`) ou `where: { id, userId }`?
- [ ] Recurso de outro usuário responde 404, não 403 (não confirma que o ID existe)? (BR-USER-002, BR-CAMP-001)
- [ ] Rota de admin/analista tem `@Roles()`? `/logs` do Discord só ADMIN/ANALYST? (BR-CHAN-009)

## 3. Isolamento entre usuários
Onde: `modules/campaigns/campaigns.service.ts`, `modules/products/` (`products.service.ts`, `public-products.controller.ts`), controllers `public-api/*`.

- [ ] `include`/`select` de relação traz só o que é do dono? Nada de `affiliateLinks: true` sem filtro de `userId`. (BR-USER-003)
- [ ] Resposta nunca traz `connection`/`credential` (mesmo cifrada), hash de senha ou segredo 2FA? (BR-USER-003, BR-AUTH-018, BR-CHAN-004)
- [ ] `/public-api/*` responde só com dados do dono da chave (`request.apiKeyUserId`)? (BR-ANLT-002, BR-LINK-005)
- [ ] `/public-api/products/random` e `/products/:id` não devolvem link monetizado de outro usuário? (BR-LINK-006)
- [ ] Feed público (`SAAS_FEED`) expõe só o que é público por definição? (BR-PUB-012)

## 4. Planos, cotas e `PlanAccessService`
Onde: `modules/shared/plan-access/plan-access.service.ts`, `modules/api-keys/guards/api-key.guard.ts`, `modules/automation/guards/plan-feature.guard.ts`.

- [ ] Nenhum service fora de `shared/plan-access/` e `payments/` consulta `Plan`/`Subscription` direto? (`CLAUDE.md`)
- [ ] Cota é conferida e consumida de forma atômica (sem corrida entre checar e gravar)? (BR-PAY-006, BR-LINK-001)
- [ ] Plano vencido ou estornado perde o recurso pago? (BR-PAY-011, BR-PAY-012)
- [ ] `api-key.guard.ts` confere `expiresAt` da chave e `hasApiAccess` do plano? (BR-PAY-015, BR-USER-005)
- [ ] Ação de automação passa pelo `PlanFeatureGuard`, inclusive pelos bots (`/divulgar` do Telegram)? (BR-PAY-014, BR-PUB-003)

## 5. Segredos e credenciais
Onde: `modules/shared/crypto/` (`credential-crypto.service.ts`, `timing-safe-equal.ts`), `config/env.schema.ts`.

- [ ] Credencial de canal/loja gravada com `credential-crypto.service.ts` e nunca devolvida? (BR-SEC-009, BR-CHAN-004, BR-MKT-004)
- [ ] Segredo, token, assinatura ou chave comparados com `shared/crypto/timing-safe-equal.ts`? (BR-SEC-010)
- [ ] Chave de API guardada em hash e mostrada uma vez só? (BR-USER-005)
- [ ] Env nova declarada em `config/env.schema.ts`, obrigatória em produção quando é segredo (ex.: `CREDENTIAL_ENCRYPTION_KEY`)? (BR-SEC-011)
- [ ] Nenhum segredo em variável `NEXT_PUBLIC_*`, em log ou em mensagem de erro?

## 6. Webhooks
Onde: `modules/payments/` (`payments.service.ts`, `utils/verify-mercadopago-signature.ts`), `modules/telegram-bot/telegram-bot.controller.ts`, `modules/discord-bot/infrastructure/discord-signature.verifier.ts`, model `WebhookEvent`.

- [ ] Mercado Pago: `x-signature` validado com janela de `ts`; status relido na API, não confiado no corpo? (BR-PAY-004)
- [ ] Stripe: `constructEvent` com o corpo cru e o segredo do webhook? (BR-PAY-009)
- [ ] Telegram: secret do header comparado em tempo constante; `update_id` repetido ignorado? (BR-CHAN-008)
- [ ] Discord: Ed25519 + timestamp em `discord-signature.verifier.ts` antes de qualquer efeito?
- [ ] `WebhookEvent` marca processado só em estado terminal, e evento `pending` não bloqueia o `approved` seguinte? (BR-PAY-005)
- [ ] Ativação confere valor e moeda pagos contra o plano, e o usuário vem do pagamento, não do corpo? (BR-PAY-003, BR-PAY-008)

## 7. Filas BullMQ
Onde: `modules/automation/queue/`, `modules/automation/sales-post-transitions.ts`, `modules/campaigns/queue/`.

- [ ] Payload do job leva só IDs (nada de credencial, token ou PII)?
- [ ] O processor revalida usuário ativo, plano, recurso e conexão antes de agir (o estado pode ter mudado na fila)?
- [ ] Retry é idempotente: alvo já enviado não reenvia; transição segue `sales-post-transitions.ts`? (BR-PUB-001, BR-PUB-002, BR-PUB-007)
- [ ] `jobId` determinístico; `run-once` não cria job com `jobId` nulo? (BR-CAMP-020)
- [ ] Aprovação dupla de rascunho não gera dois envios? (BR-PUB-002, BR-PUB-004)

## 8. Integrações externas
Onde: `modules/automation/publishers/` (`publisher-errors.ts` tem `safeFetch` e `isHttpUrl`), `modules/marketplace/`, `modules/shared/http/fetch-with-timeout.ts`.

- [ ] Loja nova só como provider no `marketplace-provider.registry.ts`, por API oficial? (BR-MKT-001, BR-SEC-001)
- [ ] URL vinda do usuário (`webhookUrl`, `baseUrl`, `imageUrl` de credencial ou DTO) bloqueia rede interna, loopback, link-local e redirect para eles? (BR-CHAN-003)
- [ ] Toda chamada de saída usa `fetchWithTimeout` (ou `safeFetch` nos publishers)? (BR-SEC-016, BR-MKT-007)
- [ ] Limite da API oficial declarado em vez de contornado (CAPTCHA, envio em massa)? Scanner só lê listagem, respeita robots.txt e para no primeiro bloqueio? (BR-SEC-001, BR-SEC-002, BR-MON-006)

## 9. Rate limit e abuso
Onde: `app.module.ts` (throttlers), decorators `@Throttle`/`@SkipThrottle`/`@Public` nos controllers.

- [ ] `@SkipThrottle` pula **os dois** nomes (`default` e `api-key`), nunca um só? (`packages/backend/CLAUDE.md`)
- [ ] `/auth/*` (login, cadastro, 2FA, reset) tem limite mais apertado que o global? (BR-AUTH-006)
- [ ] `/referrals/validate` não permite enumerar códigos? (BR-REF-004)
- [ ] `/r/:id` redireciona só para a URL gravada, com limite contra abuso? (BR-LINK-002, BR-LINK-008)
- [ ] `/content-templates/ai-generate` e `/marketplace/preview` têm plano e cota, não só throttle? (BR-CONT-002, BR-MKT-006)

## 10. Validação de entrada e erros
Onde: `main.ts` (`ValidationPipe`), DTOs do módulo, `modules/shared/filters/global-exception.filter.ts`.

- [ ] Body/query com DTO `class-validator`; `ValidationPipe` global com `whitelist` e `forbidNonWhitelisted` intactos? (BR-SEC-012)
- [ ] DTO não aceita campo que o cliente não controla (`userId`, `role`, `status`, `price`)?
- [ ] `$queryRaw`/`$executeRaw` só com template parametrizado; nada de `*Unsafe` ou concatenação?
- [ ] `P2002`/`P2003`/`P2025` não viram 500; nenhum `catch` devolve `error.message`/stack ao cliente? (BR-SEC-015)

## 11. LGPD, PII e retenção
Onde: `modules/data-retention/`, `prisma/schema.prisma` (`AuditLog`, `LoginAttempt`, `UserIpSession`, `ApiKeyRequestLog`, `AffiliateLinkClick`).

- [ ] Tabela nova com IP ou PII (`AffiliateLinkClick`, `LoginAttempt`, `UserIpSession`, `ApiKeyRequestLog`) entra no `data-retention`? (BR-SEC-006)
- [ ] `AuditLog` registra quem e o quê, sem senha, token ou corpo de requisição?
- [ ] Exportação e exclusão de dados do usuário consideradas quando o diff cria dado pessoal novo? (BR-SEC-007)

## 12. Observabilidade
Onde: processors em `*/queue/`, controllers de webhook, `modules/shared/filters/global-exception.filter.ts`.

- [ ] Log de job e de webhook leva um ID de correlação (`job.id`, ID do evento ou da requisição)?
- [ ] Nenhum log com `password`, `token`, `secret`, `apiKey`, `Authorization` ou `Cookie`?
- [ ] Erro 500 vai para o log do servidor com o ID da requisição, e o cliente recebe mensagem genérica? (BR-SEC-015)

## Anti-padrões catalogados

Padrões que já apareceram no SIL. Vários já foram corrigidos; continuam aqui como guarda contra regressão. O status
atual de cada regra está no catálogo, não aqui.

| BR | O que procurar | Correto | Change |
|---|---|---|---|
| BR-USER-003 | `include` de campanha com `affiliateLinks: true` ou `connection: true` | `select` por allowlist, links filtrados por `userId` | `fix-cross-user-data-exposure` |
| BR-LINK-006 | `findRandomApproved` / `/public-api/products/random` devolvendo `affiliateLinks` sem filtro | Só o link do dono da chave | `fix-cross-user-data-exposure` |
| BR-USER-004 | `jwt.strategy.ts` ou `api-key.guard.ts` sem checar usuário ativo | Recusa conta desativada e revoga sessões e chaves | `enforce-account-deactivation` |
| BR-USER-005 | Criação de chave sem teto; `expiresAt` no passado aceito no DTO | Teto por usuário; `expiresAt` futuro | `harden-api-keys-and-pii-retention` |
| BR-PAY-005 | `webhookEvent.upsert`/`create` marcando processado com status não terminal | Marca só em estado terminal; `pending` reprocessável | `fix-payment-webhook-idempotency` |
| BR-PAY-008 | Ativação de plano sem comparar `transaction_amount`/moeda com o plano | Valor e moeda conferidos antes de ativar | `fix-payment-webhook-idempotency` |
| BR-PAY-011, BR-PAY-012 | Vencimento ou `refunded`/`charged_back` sem rebaixar o plano | Volta ao FREE | `fix-payment-webhook-idempotency` (estorno); #93 (vencimento) |
| BR-PAY-015 | `api-key.guard.ts` sem `expiresAt` ou sem `hasApiAccess` | Os dois conferidos | `harden-api-keys-and-pii-retention` |
| BR-AUTH-009 | Endpoint de desligar 2FA sem código TOTP; código aceito duas vezes | Código exigido e consumido | `harden-two-factor` |
| BR-AUTH-010 | OAuth achando usuário por e-mail sem `email_verified` | Vincula só com e-mail verificado | `fix-oauth-account-takeover` |
| BR-AUTH-016 | `TRUST_PROXY_HOPS=0` em produção atrás de nginx | Número de saltos igual ao de proxies | `fix-client-ip-trust-proxy` |
| BR-CHAN-001 | Vínculo do Telegram por código curto sem dono nem limite de tentativa | Código preso ao solicitante, com limite | `fix-telegram-link-binding` |
| BR-CHAN-003 | `safeFetch`/`fetchWithTimeout` com `webhookUrl`/`baseUrl`/`imageUrl` checando só o esquema (`isHttpUrl`) | Bloqueio de IP privado, loopback, link-local e redirect | `block-ssrf-in-channel-integrations` |
| BR-PUB-002, BR-CAMP-020 | Aprovação sem trava de estado; `run-once` com `jobId` nulo | Transição condicional; `jobId` determinístico | #58, #67 |
| BR-PUB-003 | `/divulgar` do Telegram publicando sem `PlanFeatureGuard`/cota | Mesmo gate da API | — |
| BR-MKT-006, BR-MKT-007 | `marketplace-preview.controller.ts` só com `@Throttle`, sem plano/cota; provider sem timeout | Plano, cota e `fetchWithTimeout` | #79, #209, #59 |
| BR-SEC-015 | `catch` que devolve `error.message` ou relança como 500 | `GlobalExceptionFilter` decide | `add-global-exception-filter` |
| BR-SEC-016 | `fetch(` fora de `shared/http/fetch-with-timeout.ts` | `fetchWithTimeout` / `safeFetch` | `add-http-fetch-timeout` |
