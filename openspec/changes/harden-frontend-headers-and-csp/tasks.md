# Tasks

Executor: `frontend` (grupos 1 a 6), com um passo do `backend` (grupo 3, DTO de produto). Passos **[HUMANO]** exigem
navegador e decisão do dono. Rodar Node a partir do Windows (ver `CLAUDE.md`): em WSL use
`cmd.exe /c "cd /d <caminho Windows> && yarn ..."`. Frontend em `http://127.0.0.1:3000` (use `127.0.0.1`, não
`localhost`).

## 1. Testes antes do código (frontend)

- [x] 1.1 Escrever `src/lib/csp.test.ts` para `buildCsp(nonce, { isDev, apiOrigin })` com os cenários da spec (diretivas obrigatórias em produção, `'unsafe-eval'` só em dev, `connect-src` só com a origem da API, `img-src`). Verificar com `yarn --cwd packages/frontend test csp` falhando por `buildCsp` não existir
- [x] 1.2 Escrever `src/lib/image-url.test.ts` para `safeImageUrl` (aceita `https`; descarta `http`, `javascript:`, `data:`, `ftp:`, `httpfoo`, `//x.test`) e estender `src/lib/api.test.ts` para `getAvatarUrl` (relativo resolvido contra a API; `http://evil.test` vira `undefined`). Verificar com `yarn --cwd packages/frontend test image-url api` falhando
- [x] 1.3 Escrever `src/proxy.test.ts` (ambiente `node` por docblock, `NextRequest` simulado, `geoip-country` real ou simulado): com `TRUST_PROXY_HEADERS=true` e `X-Real-IP` de IP brasileiro define o cookie `pt`; sem a variável ignora `X-Real-IP`; com cookie de idioma existente não altera; o header de resposta `Content-Security-Policy` e o `x-nonce` da requisição existem. Verificar com `yarn --cwd packages/frontend test proxy` falhando
- [x] 1.4 Estender `src/lib/errors.test.ts`: 4xx curto passa; 5xx e 4xx com 201 caracteres devolvem o `fallback`. Verificar com `yarn --cwd packages/frontend test errors` falhando nos casos novos
- [ ] 1.5 (`backend`) Escrever `packages/backend/src/modules/products/dto/create-product.dto.spec.ts` com `class-validator` (`validate`): `http://`, `ftp://` e sem protocolo falham; `https://x.test/a.png` passa. Verificar com `yarn --cwd packages/backend test create-product.dto` falhando

## 2. Headers fixos e `poweredByHeader`

- [x] 2.1 `next.config.ts`: `poweredByHeader: false` e `async headers()` para `/:path*` com `Permissions-Policy` (`camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=()`; não incluir `clipboard-write`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` e `Referrer-Policy: strict-origin-when-cross-origin`. Verificar com `yarn --cwd packages/frontend type-check` em 0 e, com `yarn --cwd packages/frontend dev` no ar, `curl -sI http://127.0.0.1:3000/login` listando os quatro headers e sem `X-Powered-By`

## 3. Imagens só https

- [x] 3.1 Criar `src/lib/image-url.ts` (`safeImageUrl`) e ajustar `getAvatarUrl` em `src/lib/api.ts` (parse com `new URL`, `https:` ou origem da API; sem `startsWith("http")`). Verificar com `yarn --cwd packages/frontend test image-url api` passando
- [x] 3.2 Usar `safeImageUrl` e `referrerPolicy="no-referrer"` nos `<img>` de `products/product-form-dialog.tsx`, `products/products-list.tsx` e `affiliate-links/affiliate-link-form-dialog.tsx`; trocar o `z.url(...)` das imagens (`product-form-dialog.tsx:66`) por validação que exige `https` (mensagem em pt-BR e nas chaves de i18n usadas pelo formulário). Verificar com `grep -rn "<img" packages/frontend/src/components/products packages/frontend/src/components/affiliate-links` mostrando `referrerPolicy` em cada um e `yarn --cwd packages/frontend test` em 0
- [ ] 3.3 (`backend`) `@IsUrl({ protocols: ['https'], require_protocol: true })` nos dois `imageUrl` de `packages/backend/src/modules/products/dto/create-product.dto.ts`. Verificar com `yarn --cwd packages/backend test create-product.dto` passando e `yarn --cwd packages/backend lint:check` em 0
- [x] 3.4 `src/lib/errors.ts`: texto do backend só para 4xx e até 200 caracteres (spec). Verificar com `yarn --cwd packages/frontend test errors` passando

## 4. CSP, proxy e IP confiável

- [x] 4.1 Criar `src/lib/csp.ts` (`buildCsp`) e usá-lo em `src/proxy.ts`: nonce por requisição, `x-nonce` na requisição, `Content-Security-Policy-Report-Only` na resposta (design D6), mantendo o cookie de idioma e o `matcher`. Verificar com `yarn --cwd packages/frontend test csp proxy` passando
- [x] 4.2 Se houver `<script>` inline nosso (por exemplo o de `next-themes`), repassar o nonce lido de `headers()` no layout. Verificar com `grep -rn "<script\|ThemeProvider" packages/frontend/src/app packages/frontend/src/components/home` e o smoke da task 5.2 sem violação
- [x] 4.3 `getClientIp` só lê os headers com `TRUST_PROXY_HEADERS === "true"`; sem isso devolve `null`. Verificar com `yarn --cwd packages/frontend test proxy` passando
- [x] 4.4 `git rm packages/frontend/proxy.ts`. Verificar com `git ls-files packages/frontend/proxy.ts` vazio e `yarn --cwd packages/frontend build` em 0, com a saída do build listando o proxy uma única vez
- [ ] 4.5 Documentar `TRUST_PROXY_HEADERS` em `docs/ENVIRONMENT_VARIABLES.md` e nos `.env*.example` do frontend (valor de exemplo `false`); em `docker-compose.prod.yml`, serviço `frontend`, `TRUST_PROXY_HEADERS: "true"`; `docker-compose.yml` não recebe a variável. Verificar com `grep -rn "TRUST_PROXY_HEADERS" docker-compose.prod.yml docker-compose.yml docs/ENVIRONMENT_VARIABLES.md packages/frontend/.env*.example`

## 5. Smoke test e imposição da CSP (humano)

- [ ] 5.1 `yarn --cwd packages/frontend build` e `yarn --cwd packages/frontend start` (modo produção, sem `unsafe-eval`). Verificar com `curl -sI http://127.0.0.1:3000/login` mostrando `Content-Security-Policy-Report-Only` com nonces diferentes em duas chamadas
- [ ] 5.2 **[HUMANO]** Com o console do navegador aberto, navegar por `/`, `/login`, `/register`, `/dashboard`, `/products`, `/docs`, alternar tema e idioma e abrir o diálogo de produto com uma URL `https` de imagem. Verificar com nenhuma mensagem de violação de CSP no console; qualquer violação é corrigida na origem (nonce, componente) e nunca afrouxando `script-src` (ver `design.md`)
- [ ] 5.3 Trocar `Content-Security-Policy-Report-Only` por `Content-Security-Policy` em commit separado e repetir 5.2. Verificar com `curl -sI http://127.0.0.1:3000/login | grep -i "^content-security-policy:"` e o smoke sem violações
- [ ] 5.4 **[HUMANO]** Decidir sobre o risco residual de `img-src https:` (design D4): aceitar ou abrir change de proxy/allowlist. Verificar com a decisão registrada no `design.md` D4

## 6. Integração com o nginx e fechamento

- [ ] 6.1 Garantir que `harden-containers-and-nginx` não coloque CSP nem Permissions-Policy no nginx e use `X-Frame-Options: DENY`, sem `X-XSS-Protection`. Verificar com `grep -rniE "Content-Security-Policy|Permissions-Policy|X-XSS-Protection|SAMEORIGIN" nginx.conf nginx/` vazio
- [ ] 6.2 Com as duas changes aplicadas e o stack de produção no ar (`make`/scripts de `docs/DEPLOY.md`), verificar com `curl -skI https://<host>/login | grep -ciE "^(x-frame-options|x-content-type-options|referrer-policy|content-security-policy|permissions-policy):"` retornando `5`
- [ ] 6.3 Rodar a suíte completa. Verificar com `yarn --cwd packages/frontend test`, `yarn --cwd packages/frontend type-check`, `yarn --cwd packages/frontend lint` e `yarn --cwd packages/backend test products` em 0

## 7. Cookies, redirect, NEXT_PUBLIC e Cloudflare (frontend; 7.5 devops/humano)

- [x] 7.1 Testes antes: `src/lib/safe-redirect.test.ts` (cenários da spec) e caso de cookie `Secure`/`SameSite=lax` em `src/proxy.test.ts` com `NODE_ENV=production`. Verificar com `yarn --cwd packages/frontend test safe-redirect proxy` falhando
- [x] 7.2 Criar `src/lib/safe-redirect.ts`; usar em `auth-provider.tsx` (`register`, parâmetro `next`), `connections-section.tsx:34` e `billing-page.tsx:109`. Verificar com `yarn --cwd packages/frontend test` e `yarn --cwd packages/frontend type-check` em 0
- [x] 7.3 `src/proxy.ts`: `secure: process.env.NODE_ENV === "production"` no `cookies.set`; `language-switcher.tsx:38` e `sidebar.tsx:79` com `samesite=lax` e `Secure` quando `location.protocol === "https:"` (mesmo padrão de `lib/referral.ts:27`). Verificar com `yarn --cwd packages/frontend test proxy` passando e o grep de `document.cookie` da spec
- [x] 7.4 Auditar `NEXT_PUBLIC_*`. Verificar com o `grep` do cenário "nenhum nome de segredo com prefixo público" vazio
- [ ] 7.5 **[HUMANO/devops]** Conferir no painel da Cloudflare (o repositório não menciona Cloudflare em `nginx.conf`, `docs/` nem compose: configuração fica fora do código) que não há regra de cache para HTML nem de headers de segurança. Verificar com `curl -skI https://<host>/login | grep -iE "^(cache-control|cf-cache-status|strict-transport-security|content-security-policy):"` mostrando um de cada, sem `HIT`

## Workflow follow-up

`qa` valida os cenários de CSP, imagens e erros por testes e, com o frontend no ar, por `curl` e navegador
(`playwright-cli`); `verifier` roda build e testes de forma independente; `devops` analisa `docker-compose.prod.yml` e o
nginx (task 6); abrir issue para o proxy de imagens e para a proteção de rotas no servidor, se o dono quiser; arquivar
só após revisão humana (`openspec archive`).
