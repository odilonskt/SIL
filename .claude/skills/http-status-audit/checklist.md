# Checklist de HTTP e transporte do SIL

Markdown puro, usável por qualquer ferramenta ou por revisão humana. Leia só a seção tocada. Caminhos de código a
partir de `packages/backend/src/`. `BR-XXX` = regra em `docs/business-rules/BUSINESS_RULES_CATALOG.md`. Auth,
ownership, assinatura de webhook, SSRF e timeout ficam no checklist de `backend-security`.

## 1. Códigos de status de domínio
Onde: controllers e services do módulo tocado.

- [ ] Sem credencial válida -> 401; autenticado sem permissão ou plano -> 403? (BR-USER-001, BR-PAY-014)
- [ ] Recurso inexistente ou de outro usuário -> 404, nunca 403? (BR-USER-002, BR-CAMP-001)
- [ ] Conflito de unicidade -> 409 (via `P2002` ou `ConflictException` com mensagem de domínio)?
- [ ] Limite estourado -> 429 pelo `ThrottlerGuard`, sem 500 nem 400 genérico? (BR-AUTH-001)
- [ ] Dependência sem configuração (segredo de provedor ausente) -> 503? (BR-PAY-004)

## 2. Erros que viram 500 ou vazam detalhe
Onde: `modules/shared/filters/global-exception.filter.ts`, `catch` do diff.

- [ ] `P2002` 409, `P2003` 400 (409 ao remover pai com filhos), `P2025` 404 continuam no filtro? (BR-SEC-015)
- [ ] Nenhum `catch` relança como `InternalServerErrorException` um erro previsível?
- [ ] Nenhuma exceção leva `error.message`, stack, SQL ou resposta crua de provedor no corpo? (BR-SEC-015)
- [ ] Erro 500 vai ao log com o id da requisição e o cliente recebe a mensagem genérica?

## 3. Webhooks (o que o provedor recebe)
Onde: `modules/payments/payments.controller.ts` (400) e `modules/payments/providers/` (401 e 503 na verificação), `modules/payments/payments.service.ts` (replay), `modules/telegram-bot/telegram-bot.controller.ts`, `modules/discord-bot/presentation/discord-bot.controller.ts`.

- [ ] Mercado Pago: 400 sem `data.id`/`x-signature`/`x-request-id`; 401 com HMAC inválido; 503 sem segredo? (BR-PAY-004)
- [ ] Evento válido já processado (replay) -> 200, para o provedor não reenviar? (BR-PAY-005)
- [ ] Falha interna ao aplicar o efeito -> 5xx, para o provedor reenviar, e nunca 200 sem efeito? (BR-PAY-005)
- [ ] Rotas com `@HttpCode(HttpStatus.OK)` (o default de `@Post` é 201)?

## 4. `/status` (backend e frontend)
Onde: `modules/health/health.controller.ts`, `modules/health/health.service.ts`, `packages/frontend/src/app/status/page.tsx`.

- [ ] `GET /api/v1/status` público, 200 `ok` / 503 `degraded`, sem dado pessoal nem segredo no corpo?
- [ ] Throttle do `/status` declarado nos dois nomes (`default` e `api-key`)?
- [ ] `POST /status/subscribe` responde igual em todo caso (sem enumerar e-mail)? (BR-SEC-014)
- [ ] A página `/status` mostra o relatório real (lê o corpo do 503) e anuncia mudança com `aria-live`/`LiveRegion` (`docs/FRONTEND_UI.md`)?

## 5. Redirects
Onde: `modules/affiliate-links/redirect.controller.ts`, callbacks OAuth em `modules/auth/auth.controller.ts`.

- [ ] `/r/:id` responde 302 para o `generatedUrl` do banco e 404 se não existe? (BR-LINK-002)
- [ ] Nenhum parâmetro (`?url=`, `?next=`, `?redirect=`) define o destino de um redirect? (BR-LINK-002)
- [ ] Parâmetro de rastreio inválido (`?t=`) não muda o código do redirect? (BR-LINK-004)

## 6. Cookies, CORS e headers
Onde: `modules/auth/auth.controller.ts` (`res.cookie`), `main.ts` (`helmet`, `enableCors`).

- [ ] Cookie de sessão `httpOnly`, `sameSite: 'strict'` e `secure` em produção? (BR-AUTH-002, BR-SEC-013)
- [ ] CORS com `origin` = `FRONTEND_URL` e `credentials: true`; nunca `*` ou `origin: true`? (BR-SEC-012)
- [ ] `helmet` ativo com CSP estrita em produção? (BR-SEC-012)
- [ ] Mensagem de login igual (401) para e-mail inexistente e senha errada? (BR-AUTH-011)

## 7. nginx e TLS
Onde: `nginx.conf` (produção), `docs/DEPLOY.md` ("Configurar SSL" e `TRUST_PROXY_HOPS`). `nginx.staging.conf` é
HTTP-only de propósito (`add-staging-homologation-environment`, D5): ali só os itens de proxy valem.

- [ ] Porta 80 só serve o ACME e responde 301 para HTTPS?
- [ ] `ssl_certificate`, `ssl_protocols TLSv1.2 TLSv1.3` ativos e `ssl_session_tickets off`? (`harden-containers-and-nginx`)
- [ ] `Strict-Transport-Security` no `server` e repetido em todo `location` com `add_header`? (`harden-containers-and-nginx`)
- [ ] `server_tokens off`? (`harden-containers-and-nginx`)
- [ ] `proxy_set_header X-Forwarded-For` e `X-Forwarded-Proto` em todo `location` que faz proxy? (BR-AUTH-016)
- [ ] `TRUST_PROXY_HOPS` mudou? Só depois de a porta 3001 sair do público (`docs/DEPLOY.md`, `harden-compose-network-exposure`).

## 8. Frontend consumindo códigos
Onde: `packages/frontend/src/lib/api.ts`.

- [ ] 401 dispara a renovação de sessão ou o logout, exceto na própria checagem de auth?
- [ ] Erro com corpo útil (como o 503 do `/status`) é lido, não trocado por mensagem genérica?

## Anti-padrões catalogados

Guarda contra regressão; o status atual de cada regra está no catálogo.

| Fonte | O que procurar | Correto |
|---|---|---|
| BR-SEC-015 | `throw new XException(error.message)` ou `InternalServerErrorException` em `catch` | Deixar o `GlobalExceptionFilter` decidir |
| BR-USER-002 | `ForbiddenException` quando o recurso é de outro usuário | 404 |
| BR-LINK-002 | `res.redirect(` com destino vindo de `query`/`body` | Destino do banco, 302 |
| BR-PAY-004 | Webhook do Mercado Pago devolvendo 400 para HMAC inválido ou 500 sem segredo | 401 e 503 |
| BR-PAY-005 | `return` 200 antes de aplicar o efeito, ou 4xx para evento válido repetido | 200 só com efeito aplicado ou replay |
| BR-SEC-012 | `origin: '*'` ou `origin: true` com `credentials: true` | Só `FRONTEND_URL` |
| BR-AUTH-002 | `res.cookie(` de sessão sem `httpOnly`, `secure` ou `sameSite` | Os três |
| `harden-containers-and-nginx` | `# ssl_protocols`, `# ssl_certificate` comentados; `server_tokens` ausente | TLS 1.2/1.3 ativo, `server_tokens off` |
| BR-AUTH-016 | `TRUST_PROXY_HOPS` alterado antes de fechar a porta 3001 | Ordem do `docs/DEPLOY.md` |
