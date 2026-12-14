# Segurança: antes e depois

Resumo do lote de segurança (PRs #913, #914, #915 e #916). Cada linha diz o que era, o que ficou e como foi testado.
Nenhuma mudança é visível na interface; por isso o "antes e depois" é de comportamento, não de captura de tela.

| # | Antes | Depois (lido em `develop` em 2026-12-14) | Teste |
|---|-------|--------|-------|
| 1 | Requisições a URLs do usuário (imagem de produto, Postiz, Weibo) podiam alcançar IP interno (SSRF) | `fetchWithTimeout(..., { egress: 'public-only' })` usa `safe-fetch`: o IP é validado no `lookup` da própria conexão (anti-rebinding, #808), sem redirect, limite de 5 MiB e prazo. `assertSafeEgressUrl` é só checagem antecipada: **quem não usa `public-only` continua sujeito a rebinding** | `shared/http/safe-fetch.spec`, `egress-guard.spec` |
| 2 | Chamadas a APIs oficiais aceitavam qualquer host e redirect | Lista de hosts oficiais e só https, sem credenciais. Redirect: `fetchWithTimeout` não segue; a revalidação a cada salto (máx. 3) existe só em `polite-fetch` | `fetch-with-timeout.spec` |
| 3 | IPv6 6to4 e Teredo passavam pelo filtro | **Ainda não bloqueados**: `2002::/16` e `2001::/32` não estão na lista de `egress-guard.ts`; lacuna aberta | nenhum |
| 4 | Cabeçalhos HTTP sem CSP restritiva na API | CSP `default-src 'none'` e `frame-ancestors 'none'`; `/docs` com CSP própria só em `development`/`test` | `config/security-headers.spec` |
| 5 | E-mail do destinatário em log | HMAC-SHA-256 com `LOG_PII_HMAC_KEY` (obrigatória fora de dev/test), 12 hex. Em branches sem o #809 o hash é SHA-256 sem chave | `pii/hash-recipient.spec` |
| 6 | Cookie `oauth_2fa_pending` em texto puro | Selado com `sealToken` (AES-GCM); o JWT em claro antigo ainda é aceito na transição (o pending token vale 5 min) | `auth.controller.oauth.spec` |
| 7 | Conversão HTML→texto com regex sujeita a backtracking (ReDoS) | Em `develop`, passagem única sem regex (#810). **Não verificado neste PR**: em branches antigos o conversor ainda usa regex (`/<[^>]+>/g`) | `text-from-html.spec` |
| 8 | Chave de criptografia de credenciais opcional em produção | Obrigatória em produção (32+ caracteres); formato `v1:iv:tag:dados`, o legado `iv:tag:dados` continua legível; `CREDENTIAL_ENCRYPTION_KEY_PREVIOUS` só decifra (procedimento: seção "Rotação da `CREDENTIAL_ENCRYPTION_KEY`" de `docs/DEPLOY_AWS.md` em `develop`; nesta branch o arquivo ainda não tem os passos). Trocar a chave sem pôr a antiga em `_PREVIOUS` torna as credenciais ilegíveis | `credential-crypto.spec` (não verificado neste PR) |
| 9 | Login sem limite por conta | Contador por **hash do e-mail** (10 erros em 15 min, janela fixa), igual para e-mail existente ou não. **Não há** chave e-mail+IP nem teto de 50 por e-mail; o limite por IP é só o throttler global | `auth.service.spec` |
| 10 | Token de 2FA reutilizável; contador de falhas fácil de burlar | Pending token com `jti` consumido uma vez (`claimOnce`) no login. **Ausente**: o código de backup é conferido com `findUnique` e marcado com `update` por id, sem escrita condicional (corrida possível entre duas requisições) | `modules/auth` |
| 11 | Erro de destino bloqueado vazava detalhe | 400 genérico; detalhe só no log, com dados sensíveis mascarados | `global-exception.filter.spec` |
| 12 | Links vindos da API iam direto para `href` | Cards assistidos (`assisted-posts-section`) passam imagem e `waMeUrl` por `safeHttpsUrl` (https e hosts exatos). `X-Frame-Options: DENY` em `nginx.conf` e `next.config.ts` (a API usa `frame-ancestors 'none'`) | `safe-redirect.test`, `assisted-posts-section.test` |
| 13 | Compose de produção sem endurecimento | **Só o nginx foi fixado** (`nginx:1.31-alpine` em `develop`). `read_only`, `tmpfs`, `cap_drop` e `no-new-privileges` **não** estão nos arquivos de compose de produção | não executado (ver abaixo) |

## Como reproduzir

Rode a partir de `develop` com os PRs de segurança já mesclados (`git checkout develop && git pull`). Em outra branch, `shared/http/safe-fetch.spec`, `credential-crypto.spec`, `hash-recipient.spec` e `text-from-html.spec` podem não existir: as verificações listadas ficam indisponíveis.

```bash
yarn --cwd packages/backend test --testPathPatterns="shared/http|shared/crypto|shared/mail|modules/auth|global-exception|config/security-headers"
yarn --cwd packages/frontend test --testPathPatterns="safe-redirect|assisted|telegram"
```

## Não verificado

Estado de `develop` conferido só por leitura do código (nenhum teste rodado para este documento). Suíte completa, e2e, Redis e Postgres reais (operações atômicas só em mock), build Docker, `docker compose config`, `nginx -t`, Swagger com CSP no navegador, Node 22.

## Fora destes PRs (decisão do dono)

Alertas de code scanning marcados como falso positivo: #9 (MD5 exigido pela API JD Union), #10 e #11 (SHA-256 de token aleatório), #12 (HMAC-SHA1 do OAuth 1.0a do X), #14 (código de teste), #21 (cookie já selado). Dependabot #807 (`glob`, `minimatch`): o dono atualiza o `yarn.lock`.

Refs #689
