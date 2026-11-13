---
name: http-status-audit
description: Auditoria da semântica HTTP e do transporte do SIL - código de status por erro, erro que vira 500 ou vaza detalhe, resposta de webhook ao provedor, /status, redirects, cookies, CORS, nginx e TLS. Use ao revisar controller, filtro de erro, webhook, redirect, página /status, nginx.conf ou PR que toque transporte. Somente leitura; saída BLOQUEIA/SUGESTÃO/DÚVIDA com arquivo:linha e HTTP VERDICT.
when_to_use: endpoint-audit, pr-review, transport-audit, status-page-review, error-handling-review
version: 1.0
user-invocable: true
model: inherit
allowed-tools: Read, Grep, Glob, Bash
---

# HTTP e transporte do SIL

Só o **código e o corpo que o SIL devolve** e o **transporte que aceita**. Auth, ownership, segredos, assinatura e
idempotência de webhook, SSRF e timeout: `backend-security`. Estilo e contrato: `revisao-regras-backend`.
Read-only: não corrige, não reconfigura nginx/Docker/TLS, não acessa host fora de `localhost`, não lê `.env*` reais.

## Economia de tokens

- Diff só de CSS, docs ou teste sem mudança de comportamento: `HTTP VERDICT: PASS` sem varrer.
- `checklist.md` (nesta pasta): uma seção por superfície com a linha "Onde:". Abra só as seções tocadas
  (`grep -n '^## ' checklist.md`, depois `sed -n`).
- Varredura só no escopo: `bash .claude/skills/http-status-audit/scripts/varredura-http.sh <caminho...>` (aceita
  diretório de código e `nginx*.conf`). Mais de 50 hits é ruído: reduza o escopo. Zero hits não quer dizer limpo:
  webhook, `/status`, CORS e cookie se conferem lendo os arquivos da linha "Onde:".
- Leia só o trecho do hit. Resposta em até ~15 linhas.

## Regras com lastro

1. 401 = sem credencial válida; 403 = autenticado sem permissão ou plano; recurso inexistente **ou de outro usuário** = 404 (BR-USER-002, BR-CAMP-001).
2. Erro do Prisma só pelo `GlobalExceptionFilter`: `P2002` 409, `P2003` 400/409, `P2025` 404, resto 500 genérico com o detalhe só no log (`packages/backend/CLAUDE.md`, BR-SEC-015).
3. Corpo de erro sem stack, SQL, caminho interno nem `message` de provedor (BR-SEC-015).
4. Webhook do Mercado Pago: 400 sem `data.id`/`x-signature`/`x-request-id`, 401 com HMAC inválido, 503 sem segredo configurado, 200 em sucesso e em replay (BR-PAY-004, BR-PAY-005). Stripe: só a verificação (`constructEvent` com corpo cru) é fixada; o código devolvido não é achado.
5. `GET /r/:id`: 302 para o `generatedUrl` gravado, 404 se não existe, nenhum parâmetro define o destino (BR-LINK-002).
6. `GET /api/v1/status`: público, 200 `ok` / 503 `degraded`, throttle nos dois nomes (`modules/health/health.controller.ts`).
7. Mesma resposta para e-mail inexistente e senha errada (BR-AUTH-011) e para qualquer inscrição no status (BR-SEC-014).
8. Cookie de sessão `httpOnly`, `sameSite: 'strict'`, `secure` em produção (BR-AUTH-002, BR-SEC-013).
9. CORS só `FRONTEND_URL` com credenciais; helmet com CSP estrita em produção (BR-SEC-012).
10. nginx: 80 -> 443 com 301, HSTS, `X-Forwarded-For`/`X-Forwarded-Proto`, TLS 1.2 e 1.3, `server_tokens off` (change `harden-containers-and-nginx`); `TRUST_PROXY_HOPS` só depois de fechar a porta 3001 (`docs/DEPLOY.md`, BR-AUTH-016).

Código que nenhum BR, `CLAUDE.md`, change OpenSpec ou `docs/DEPLOY.md` fixa não é achado (ex.: 403 vs 401 no webhook
do Telegram). `@HttpCode(200)` explícito em rota que já é 200 não é achado.

## Procedimento

1. Escopo: `git diff <base>...HEAD --stat` (base padrão `develop`), módulo, endpoint ou `nginx*.conf`.
2. Varredura no escopo e seções do checklist tocadas.
3. Leia handler + guard + service/provider + `GlobalExceptionFilter` antes de afirmar o código devolvido; teste existente vale como prova.
4. Teste que conferia 401/403/404/409/429/503 apagado ou afrouxado no diff = BLOQUEIA.
5. Cada achado com `BR-XXX` (ou a fonte acima) + `arquivo:linha` + código esperado vs. observado.

## Severidade

- **BLOQUEIA:** erro previsível virando 500 ou vazando detalhe; 403 onde a regra pede 404 (revela existência);
  redirect com destino vindo da requisição; webhook com código que faz o provedor parar de reenviar sem efeito
  aplicado; cookie de sessão sem `httpOnly`/`secure` em produção; CORS `*` com credenciais; TLS, HSTS ou 80 -> 443
  removidos; teste de código de status enfraquecido.
- **SUGESTÃO:** código diferente do documentado sem impacto de segurança; header de transporte faltando sem brecha direta.
- **DÚVIDA:** decisão do dono: `TRUST_PROXY_HOPS`, `X-API-Key` fora do CORS (BR-SEC-012), CSRF descrito no
  `docs/SECURITY.md` e inexistente (BR-SEC-013), HSTS `preload`. Nunca vira BLOQUEIA.

## Saída

```
BLOQUEIA packages/backend/src/modules/x/x.service.ts:42 - recurso de outro usuário responde 403 (esperado 404, BR-USER-002) - teste: não
SUGESTÃO nginx.conf:75 - ssl_protocols comentado (esperado TLS 1.2/1.3, harden-containers-and-nginx)
DÚVIDA   packages/backend/src/main.ts:72 - X-API-Key fora do CORS: a API pública é usada do navegador? (BR-SEC-012)

HTTP VERDICT: PASS | FAIL
escopo: <módulo, diff, endpoint ou nginx>
achados: <x> BLOQUEIA, <y> SUGESTÃO, <z> DÚVIDA
códigos conferidos: <ex.: 200, 302, 401, 404, 503>
BRs: <ids>
não verificado: <o que ficou fora>
```

`FAIL` com qualquer BLOQUEIA. Dentro do agente `security`, os achados entram no bloco `SECURITY VERDICT` (o hook
`handoff.js` só valida esse); fora dele, use o `HTTP VERDICT`.

## Manutenção

BR mudou de status, change arquivada ou `nginx.conf`/`main.ts` mudou: atualize a linha do `checklist.md` (change
arquivada vira "corrigido", o padrão de busca fica). Suba `version` e anote no `README.md`.
