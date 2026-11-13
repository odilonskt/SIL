# http-status-audit

Skill de auditoria da semântica HTTP e do transporte do SIL. Entrada: `SKILL.md` (lido sob demanda pelo agente
`security` quando o escopo toca códigos, redirect, cookie, CORS, `/status` ou nginx). Checklist: `checklist.md`
(Markdown puro, lido por seção). Varredura: `scripts/varredura-http.sh [caminho...]` (código e `nginx*.conf`).
Auth, ownership, assinatura de webhook, SSRF e timeout ficam na `backend-security`.

## Smoke test

**2026-11-09**, `origin/develop` em `dcd51d5`, rodado por um agente sem contexto prévio que só leu `SKILL.md`.

| Caso | Escopo | Resultado | Falso positivo |
|---|---|---|---|
| BR-PAY-005 / BR-PAY-004 | `modules/payments` | `PASS`: 400, 401, 503, 200 e replay 200 conferidos no controller, nos providers e no service | Nenhum. O BR-PAY-005 que o catálogo de 06/11 dava como aberto já está corrigido no `develop` |
| BR-SEC-015 | `modules/shared/filters` + `modules/content` | `PASS`, 1 SUGESTÃO: `content-templates.service.ts:22` devolve `error.message` de um erro de domínio (400 intencional, só cita a variável do usuário) | Nenhum. O filtro global mapeia `P2002`/`P2003`/`P2025` |
| Diff limpo | `git diff 0e026ce^ 0e026ce` | `PASS`, 0 achados | Nenhum |
| nginx | `nginx.conf`, `nginx.staging.conf` | `PASS`, 2 SUGESTÃO: TLS comentado em `nginx.conf:73-76`; faltam `ssl_session_tickets off` e `server_tokens off` (change `harden-containers-and-nginx`) | Nenhum. Staging é HTTP-only de propósito (D5) e foi pulado |

Ajustes feitos depois do teste: a linha "Onde:" dos webhooks aponta os providers (onde ficam o 401 e o 503); a skill
avisa que zero hits não quer dizer limpo; o Stripe ficou explícito como "só a verificação é fixada".

## Fora de propósito

- `skills-lock.json`: só trava skills de terceiros (`docs/WORKFLOW.md`).
- `X-Request-ID`, `limit_req_status 429`, `proxy_intercept_errors`, 422 para validação do Prisma, `P1001` -> 503,
  `Retry-After`, timeout e cache da página `/status`, HSTS `preload`, OCSP: sem lastro no catálogo, `CLAUDE.md`,
  `docs/DEPLOY.md` ou change OpenSpec. Entram quando uma regra for escrita.
- Webhook do Telegram 403 vs 401 e Discord: nenhum BR fixa o código; a assinatura é da `backend-security`.
- Seções 4.1-4.12 do pedido viraram 8 seções (as de TLS, cookies, CORS e headers se juntaram) para ler menos.
- Seis scripts pedidos viraram um: timeout e SSRF já estão em `backend-security/scripts/varredura-sil.sh`; contagem
  de `@HttpCode` deu 23 hits de ruído no repo e saiu.
- Linha "skills relacionadas" na `revisao-regras-backend`: o `revisor` pré-carrega aquela skill; a linha custaria
  tokens em toda revisão.
