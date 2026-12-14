# Segurança: antes e depois

Resumo do lote de segurança (PRs #913, #914, #915 e #916). Cada linha diz o que era, o que ficou e como foi testado.
Nenhuma mudança é visível na interface, exceto os avisos do item 12; por isso o "antes e depois" é de comportamento, não de captura de tela.

| # | Antes | Depois | Teste |
|---|-------|--------|-------|
| 1 | Requisições a URLs do usuário (imagem de produto, Postiz, Weibo) podiam alcançar IP interno (SSRF, DNS rebinding) | `public-fetch`: resolve o DNS uma vez, bloqueia faixas privadas, sem redirect, limite de 5 MiB e prazo | `shared/http` (specs de rede) |
| 2 | Chamadas a APIs oficiais aceitavam qualquer host e redirect | Lista de hosts oficiais, só https, sem credenciais, redirect revalidado a cada salto (máx. 3) | `fetch-with-timeout.spec` |
| 3 | IPv6 6to4 e Teredo passavam pelo filtro | `2002::/16` e `2001::/32` bloqueados | `egress-guard.spec` |
| 4 | Cabeçalhos HTTP sem CSP restritiva na API | CSP `default-src 'none'`; `/docs` com CSP própria fora de produção | `security-headers` |
| 5 | E-mail do destinatário em log | HMAC-SHA-256 com `LOG_PII_HMAC_KEY` (obrigatória em produção) | `pii/hash-recipient.spec` |
| 6 | Cookie `oauth_2fa_pending` em texto puro | Selado com AES-256-GCM (lê o antigo por 5 min na troca) | `auth.controller.oauth.spec` |
| 7 | Conversão HTML→texto com regex sujeita a backtracking (ReDoS) | Passagem única, linear | `text-from-html(.qa).spec` |
| 8 | Chave de criptografia de credenciais opcional em produção | Obrigatória (32+); formato `v1:`; chave anterior só para leitura | `credential-crypto.spec` |
| 9 | Login só limitado por IP | Bloqueio por e-mail+IP (10 em 15 min), teto de 50 por e-mail | `auth.service.spec` |
| 10 | Token de 2FA reutilizável; contador de falhas fácil de burlar | `jti` consumido uma vez após o TOTP válido; contadores por conta+IP e por conta, incrementados antes de conferir; código de backup consumido de forma atômica | `modules/auth` |
| 11 | Erro de destino bloqueado vazava detalhe | 400 genérico; detalhe só no log, com dados sensíveis mascarados | `global-exception.filter.spec` |
| 12 | Links vindos da API iam direto para `href` | `safeHttpsUrl` (https e hosts exatos); link inválido mostra aviso e não some em silêncio; `X-Frame-Options: DENY` único | `safe-redirect`, cards do front |
| 13 | Compose de produção sem endurecimento | `read_only`, `tmpfs`, `cap_drop ALL`, `no-new-privileges`, nginx fixado | não executado (ver abaixo) |

## Como reproduzir

```bash
yarn --cwd packages/backend test --testPathPatterns="shared/http|shared/crypto|shared/mail|modules/auth|global-exception|security-headers"
yarn --cwd packages/frontend test --testPathPatterns="safe-redirect|assisted|telegram"
```

## Não verificado

Suíte completa, e2e, Redis e Postgres reais (operações atômicas só em mock), build Docker, `docker compose config`, `nginx -t`, Swagger com CSP no navegador, Node 22.

## Fora destes PRs (decisão do dono)

Alertas de code scanning marcados como falso positivo: #9 (MD5 exigido pela API JD Union), #10 e #11 (SHA-256 de token aleatório), #12 (HMAC-SHA1 do OAuth 1.0a do X), #14 (código de teste), #21 (cookie já selado). Dependabot #807 (`glob`, `minimatch`): o dono atualiza o `yarn.lock`.

Refs #689
