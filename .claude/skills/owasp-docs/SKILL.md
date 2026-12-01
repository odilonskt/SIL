---
name: owasp-docs
description: Reúne fatos das fontes oficiais da OWASP (Top 10 2025, ASVS 5.0, Cheat Sheets) e de MDN/W3C sobre segurança de aplicação web no front end (Next.js 16, React 19) e no back end (NestJS 11, Prisma 7), e confronta cada controle com o que o código do SIL faz. Usar ao mexer em CSP e cabeçalhos, cookies e sessão, login e senha, JWT, XSS, CSRF, validação de entrada, upload, SSRF, redirecionamento, logs, erros e segredos, ou ao revisar segurança. Ownership, DTOs e criptografia de dados ficam em nestjs-seguranca-solid; assinatura de webhook em webhooks-docs.
---

# owasp-docs (só de fonte oficial, lido em 2026-11-30)

Base: `CS` = https://cheatsheetseries.owasp.org/cheatsheets ; Top 10 vigente = edição 2025 (https://top10.owasp.org/2025);
ASVS vigente = 5.0.0, de 30 de maio de 2025 (https://asvs.owasp.org/): L1 ~20% dos requisitos, L2 ~70% somando L1 e L2, L3 o restante.
Leia só a referência da tarefa. Cada arquivo traz URL, data e uma seção "Não verificado". Páginas lidas por WebFetch (resumo de modelo).

| Tarefa | Referência |
|---|---|
| XSS, DOM XSS, CSRF, cookie, `postMessage`, o que é regra de navegador x de servidor | references/front-end-navegador.md |
| CSP com nonce/hash, Report-Only, HSTS, `X-Frame-Options`, COOP/CORP, Permissions-Policy | references/cabecalhos-csp.md |
| Login, senha (Argon2id), sessão, JWT, validação de entrada, REST, ASVS e Top 10 | references/back-end-entrada-e-sessao.md |
| SSRF, upload de arquivo, redirecionamento (`next`, OAuth, checkout) | references/ssrf-upload-redirect.md |
| Log, tratamento de erro, segredos, cifra em repouso | references/logs-erros-segredos.md |

## 10 armadilhas

1. Nonce de CSP precisa ser novo por resposta e a página tem que ser gerada no servidor; página estática usa hash. `CS/Content_Security_Policy_Cheat_Sheet.html` e https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP
2. Com nonce ou hash na diretiva, o navegador ignora `'unsafe-inline'`; `'unsafe-eval'` continua valendo; `frame-ancestors` e `Report-Only` não funcionam em `<meta>`. https://www.w3.org/TR/CSP3/
3. `'strict-dynamic'` deixa o script confiado carregar outros: se ele criar `<script>` a partir de entrada do usuário, a CSP não barra. https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP
4. `SameSite` não substitui token de CSRF, não cobre GET que muda estado nem domínio compartilhado com host não confiável, e XSS derrota qualquer defesa de CSRF. `CS/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html`
5. `HttpOnly` não impede o cookie de ir em `fetch()`; só impede a leitura por script. `__Host-` exige `Secure`, sem `Domain`, `Path=/`. https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie
6. `dangerouslySetInnerHTML` com dado do usuário é XSS; o React 19 bloqueia `javascript:` em `href`/`src`, mas a Cheat Sheet ainda manda validar a URL na aplicação. `CS/Cross_Site_Scripting_Prevention_Cheat_Sheet.html`
7. Validação de entrada não substitui query parametrizada, codificação de saída nem checagem de autorização; rejeite, não conserte. `CS/Input_Validation_Cheat_Sheet.html`
8. JWT: fixe o algoritmo no código, rejeite `none`, exija `exp`, `iss`, `aud`, segredo HMAC com pelo menos 160 bits de entropia; a página desencoraja JWT como sessão stateless. `CS/JSON_Web_Token_Cheat_Sheet.html`
9. SSRF: checar o DNS e depois deixar o `fetch` resolver de novo abre rebinding; conecte no IP validado, revalide a cada redirect, normalize IPv4 mapeado em IPv6. `CS/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html`
10. Senha: Argon2id com no mínimo m=19 MiB, t=2, p=1; bcrypt só legado, com limite de 72 bytes; sem regra de composição nem troca periódica. `CS/Password_Storage_Cheat_Sheet.html` e `CS/Authentication_Cheat_Sheet.html`

## No SIL (conferido no código, 2026-11-30)
Faz (fato do código):
- Front: nonce por requisição em `proxy.ts`; `buildCsp` com `strict-dynamic`, `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`,
  `form-action 'self'`; `next.config.ts` com `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `poweredByHeader: false`;
  `safeRedirect`/`safeExternalRedirect`; sem token em `localStorage`.
- Back: `JwtAuthGuard` + `ThrottlerGuard` globais (120/min e 60/min; 5/min no auth) com Redis; `ValidationPipe` `whitelist` + `forbidNonWhitelisted`;
  helmet (CSP `default-src 'none'` em produção); CORS de origem única; cookie `access_token` `httpOnly` + `SameSite=Strict`; sessão revogável
  (`Session` com SHA-256 do token, apagada no logout e na troca de senha); Argon2id; filtro global de exceções com 500 genérico e `redactSensitive`;
  `assertSafeEgressUrl` (https, sem credencial, `BlockList`, `redirect: 'manual'`); AES-256-GCM em credenciais; avatar com magic bytes, 5 MB e nome UUID.
Falta (confirmado no código):
- CSP só em `Content-Security-Policy-Report-Only` e sem `report-to`/`report-uri`; `style-src 'unsafe-inline'`; sem HSTS, COOP e CORP no `next.config.ts`
  (HSTS só no nginx, sem `preload`; `nginx.staging.conf` sem HSTS).
- Sem token de CSRF nem checagem de `Origin`/`Sec-Fetch-Site`: só `SameSite=Strict` e CORS.
- Sem bloqueio de login por conta (só limite por IP), sem timeout ocioso (sessão fixa de 7 dias), cookie sem `__Host-`, MFA opcional.
- `JWT_SECRET` com mínimo de 16 caracteres; sem `algorithms`, `iss` ou `aud` explícitos.
- SSRF: rebinding declarado como `shortcut` no próprio arquivo; `::ffff:0:0/96` ausente da lista; sem limite de porta nem de tamanho de resposta.
- Avatar sem recodificação (EXIF fica) e sem antivírus; arquivos no disco do contêiner.
- `scrypt` com salt fixo no código e sem versão/rotação de chave; sem detector de segredo em `.github`.

## Não verificado
- Parâmetros reais do Argon2id e comportamento do `passport-jwt` com `alg: none` (não li `node_modules`).
- Cabeçalhos da resposta real em deploy (nginx + Next); não chamei nenhum site. O nginx manda `SAMEORIGIN` e o Next `DENY`.
- Doc do Next 16 sobre nonce, doc do helmet, e W3C CSP3 além dos primeiros 100 mil caracteres.
- Ownership por rota e varredura de `console.log` com dado sensível.
