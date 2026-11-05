## ADDED Requirements

### Requirement: CSP com nonce por requisição
Toda resposta de página do frontend (rotas atendidas por `src/proxy.ts`) SHALL incluir `Content-Security-Policy` com um
nonce novo a cada requisição, repassado à renderização pelo header de requisição `x-nonce`, sem `'unsafe-inline'` em
`script-src`, com `frame-ancestors 'none'` e `connect-src` limitada à origem da API. A política SHALL ser construída por
uma função pura `buildCsp`, testável; as diretivas exatas estão nos cenários.

#### Scenario: nonce diferente a cada requisição
- **WHEN** se executa `curl -sI http://127.0.0.1:3000/login` duas vezes com o frontend no ar
- **THEN** ambas trazem `Content-Security-Policy` com `script-src ... 'nonce-...'` e os dois valores de nonce são
  diferentes

#### Scenario: diretivas obrigatórias presentes
- **WHEN** roda `yarn --cwd packages/frontend test csp` com o teste de `buildCsp` para `production`
- **THEN** a saída contém `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`,
  `upgrade-insecure-requests`, `img-src 'self' data: blob: https:` (mais a origem da API), o nonce informado, e não contém `'unsafe-inline'` em `script-src` nem `'unsafe-eval'`

#### Scenario: desenvolvimento permite o que o Next precisa
- **WHEN** o teste de `buildCsp` roda para `development`
- **THEN** `script-src` inclui `'unsafe-eval'` (necessário ao refresh do Next) e `upgrade-insecure-requests` não aparece

#### Scenario: a API configurada é a única origem de conexão externa
- **WHEN** o teste de `buildCsp` recebe `https://api.exemplo.test/api/v1` como origem da API
- **THEN** `connect-src` é `'self' https://api.exemplo.test` e nenhum outro host aparece

#### Scenario: páginas continuam funcionando sob a CSP
- **WHEN** no smoke test (task 5.2), com o header em modo imposto, se abrem `/`, `/login`, `/register`, `/dashboard`,
  `/products` e uma página de `/docs`
- **THEN** o console do navegador não mostra nenhum `Refused to ...` por violação de CSP e o tema claro/escuro continua
  alternando

#### Scenario: rotas estáticas e de API ficam fora
- **WHEN** se lê o `matcher` de `src/proxy.ts`
- **THEN** ele continua excluindo `api`, `_next/static`, `_next/image`, `favicon.ico`, `sitemap.xml` e `robots.txt`

### Requirement: Cabeçalhos de segurança fixos em todos os ambientes
O `next.config.ts` SHALL definir `headers()` para todas as rotas com `Permissions-Policy` (desligando ao menos `camera`,
`microphone`, `geolocation`, `payment`, `usb` e `bluetooth`, sem restringir `clipboard-write`), `X-Content-Type-Options:
nosniff`, `X-Frame-Options: DENY` e `Referrer-Policy: strict-origin-when-cross-origin`, e SHALL definir `poweredByHeader:
false`. Esses headers SHALL aparecer sem depender de nginx.

#### Scenario: headers presentes direto no Next
- **WHEN** se executa `curl -sI http://127.0.0.1:3000/login` com o frontend no ar e sem nginx
- **THEN** a resposta traz `Permissions-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` e
  `Referrer-Policy: strict-origin-when-cross-origin`, e não traz `X-Powered-By`

#### Scenario: copiar para a área de transferência continua permitido
- **WHEN** se lê o valor de `Permissions-Policy`
- **THEN** ele não contém `clipboard-write`, e o botão de copiar link de `affiliate-links-list.tsx` continua funcionando
  no navegador (teste manual do smoke)

### Requirement: Sem header duplicado atrás do nginx
Atrás do nginx, cada header de segurança SHALL aparecer uma única vez na resposta, o nginx SHALL NOT definir
`Content-Security-Policy` nem `Permissions-Policy`, e os valores repetidos pelo nginx (`X-Frame-Options`,
`X-Content-Type-Options`, `Referrer-Policy`) SHALL ser idênticos aos do Next.

#### Scenario: cada header uma vez
- **WHEN** com as changes `harden-frontend-headers-and-csp` e `harden-containers-and-nginx` aplicadas, se executa
  `curl -skI https://<host>/login | grep -ciE "^(x-frame-options|x-content-type-options|referrer-policy|content-security-policy|permissions-policy):"`
- **THEN** o resultado é `5`, ou seja, uma linha por header

#### Scenario: nginx sem CSP própria
- **WHEN** se executa `grep -rniE "Content-Security-Policy|Permissions-Policy|X-XSS-Protection" nginx.conf nginx/`
- **THEN** a saída é vazia

### Requirement: Imagens externas só por https
Toda URL de imagem exibida em `<img>` e vinda de usuário ou da API SHALL passar por `safeImageUrl`, que só devolve
`https:` (ou caminho relativo de avatar resolvido contra a origem da API). Os formulários e o DTO de produto do backend
(`@IsUrl({ protocols: ['https'], require_protocol: true })`) SHALL exigir `https`, os `<img>` externos SHALL declarar
`referrerPolicy="no-referrer"` e a CSP SHALL ter `img-src 'self' data: blob: https:` mais a origem da API.

#### Scenario: esquemas inseguros são descartados
- **WHEN** roda `yarn --cwd packages/frontend test image-url` com `safeImageUrl` recebendo `http://x.test/a.png`,
  `javascript:alert(1)`, `data:image/png;base64,AAAA`, `ftp://x.test/a.png`, `httpfoo` e `//x.test/a.png`
- **THEN** todos devolvem `undefined`, e `https://x.test/a.png` devolve a própria URL

#### Scenario: avatar relativo continua funcionando
- **WHEN** o teste de `getAvatarUrl` recebe `/uploads/avatars/a.png` com a origem da API `https://api.exemplo.test`
- **THEN** devolve `https://api.exemplo.test/uploads/avatars/a.png`, e `http://evil.test/a.png` devolve `undefined`

#### Scenario: formulário recusa http
- **WHEN** no formulário de produto se digita `http://x.test/a.png` no campo de imagem e se envia
- **THEN** o formulário mostra erro de validação e nenhuma requisição é enviada

#### Scenario: servidor recusa http e ftp
- **WHEN** roda `yarn --cwd packages/backend test create-product.dto` com `imageUrl` igual a `http://x.test/a.png`,
  `ftp://x.test/a.png` e `x.test/a.png`
- **THEN** a validação falha nos três e passa com `https://x.test/a.png`

#### Scenario: imagem sem Referer
- **WHEN** se executa `grep -rn "<img" packages/frontend/src/components/products packages/frontend/src/components/affiliate-links`
- **THEN** cada `<img>` com `src` externo traz `referrerPolicy="no-referrer"`

### Requirement: Um único proxy do Next, sem log de requisições
O pacote do frontend SHALL ter apenas `src/proxy.ts`; `packages/frontend/proxy.ts` SHALL ser removido do Git. O
comportamento atual do `src/proxy.ts` (cookie de idioma na primeira visita) SHALL ser preservado.

#### Scenario: arquivo da raiz removido
- **WHEN** se executa `git ls-files packages/frontend/proxy.ts`
- **THEN** a saída é vazia, e `grep -rn "console.log" packages/frontend/src/proxy.ts` também

#### Scenario: idioma por IP continua funcionando atrás de proxy confiável
- **WHEN** roda `yarn --cwd packages/frontend test proxy` com `TRUST_PROXY_HEADERS=true`, `X-Real-IP` de um IP
  brasileiro e sem cookie de idioma
- **THEN** a resposta define o cookie de idioma `pt`

### Requirement: IP do cliente só de proxy confiável
`getClientIp` SHALL ler `x-real-ip` e `x-forwarded-for` somente quando `TRUST_PROXY_HEADERS` for `true`. Sem a variável,
SHALL devolver `null` e o idioma SHALL cair no `Accept-Language`. A variável SHALL ser `true` apenas no serviço `frontend`
de `docker-compose.prod.yml`.

#### Scenario: header forjado é ignorado sem proxy
- **WHEN** o teste chama `proxy` sem `TRUST_PROXY_HEADERS` e com `X-Real-IP` de um IP japonês
- **THEN** nenhum cookie de idioma é definido pelo IP

#### Scenario: variável declarada e documentada
- **WHEN** se executa `grep -rn "TRUST_PROXY_HEADERS" docker-compose.prod.yml docker-compose.yml docs/ENVIRONMENT_VARIABLES.md`
- **THEN** aparece como `"true"` só no serviço `frontend` de `docker-compose.prod.yml`, não aparece em `docker-compose.yml`
  e está descrita em `docs/ENVIRONMENT_VARIABLES.md`

### Requirement: Mensagens de erro do backend limitadas
`getApiErrorMessage` SHALL devolver o texto do backend apenas para resposta 4xx e com no máximo 200 caracteres; para 5xx,
texto maior ou ausente SHALL devolver o `fallback`.

#### Scenario: 4xx curto passa
- **WHEN** `yarn --cwd packages/frontend test errors` chama `getApiErrorMessage` com um erro 400 e `message: "Email já em uso"`
- **THEN** devolve `Email já em uso`

#### Scenario: 5xx e texto longo usam o fallback
- **WHEN** o teste chama a função com um erro 500 com mensagem, e com um erro 400 cuja mensagem tem 201 caracteres
- **THEN** ambos devolvem o `fallback`

### Requirement: Cookies do frontend com Secure e SameSite
Todo cookie definido pelo frontend SHALL declarar `SameSite=Lax` (ou mais estrito) e `Secure` em HTTPS. Alvos:
`NEXT_LOCALE` (`src/proxy.ts`, `language-switcher.tsx:38`), `ref` (`lib/referral.ts:28`, já conforme) e sidebar
(`ui/sidebar.tsx:79`, sem `SameSite`). O cookie de sessão é do backend (`auth.service.ts:287-289`) e o frontend SHALL NOT
reescrevê-lo.

#### Scenario: NEXT_LOCALE do proxy em produção
- **WHEN** `yarn --cwd packages/frontend test proxy` roda com `NODE_ENV=production`, `TRUST_PROXY_HEADERS=true` e
  `X-Real-IP` de IP brasileiro, sem cookie de idioma
- **THEN** o `Set-Cookie` de `NEXT_LOCALE` contém `Secure`, `SameSite=lax` e `Path=/`

#### Scenario: cookies definidos no navegador
- **WHEN** `grep -rnE "document\.cookie *=" packages/frontend/src --include=*.tsx --include=*.ts` (sem testes) é executado
- **THEN** cada atribuição traz `samesite`/`SameSite` e `Secure` condicional ao protocolo `https:`

### Requirement: Redirecionamento só para destino interno
Todo destino de navegação vindo de parâmetro, formulário ou API SHALL passar por `safeRedirect`
(`src/lib/safe-redirect.ts`): só caminho interno com um único `/`; para `authorizeUrl` (`connections-section.tsx:34`) e
`checkoutUrl` (`billing-page.tsx:109`), só `https:`. Valor recusado SHALL cair em `/dashboard`. Hoje nenhum componente lê
`?next=` (o `register-form.tsx` não repassa `next`), então o helper é preventivo.

#### Scenario: destinos externos recusados
- **WHEN** roda `yarn --cwd packages/frontend test safe-redirect` com `https://evil.test`, `//evil.test`,
  `/\evil.test`, `javascript:alert(1)` e `/%0d%0a/evil.test`
- **THEN** todos devolvem `/dashboard`, e `/products?search=a` devolve a própria entrada

#### Scenario: URL de provedor só https
- **WHEN** o teste chama a variante de URL externa com `http://pay.test/x` e `javascript:alert(1)`
- **THEN** ambas são recusadas, e `https://pay.test/x` é aceita

### Requirement: Nenhum segredo em variável NEXT_PUBLIC_*
Variáveis `NEXT_PUBLIC_*` são embutidas no JavaScript entregue ao navegador, então SHALL conter só valores públicos por
natureza (URL da API, URL do app, IDs de cliente OAuth, chave publicável do Stripe, DSN do Sentry, ID do GA, flags).
Chave secreta, `client_secret`, token ou senha SHALL NOT usar o prefixo `NEXT_PUBLIC_`. Lista verificada em
`packages/frontend/.env.example:4-25`, `docker-compose.prod.yml:83-88` e `packages/frontend/Dockerfile:14,41`.

#### Scenario: nenhum nome de segredo com prefixo público
- **WHEN** se executa `grep -rniE "NEXT_PUBLIC_[A-Z_]*(SECRET|PASSWORD|PRIVATE|TOKEN|SERVICE_KEY)" packages/frontend docker-compose*.yml .github/workflows --include=* --exclude-dir=node_modules --exclude-dir=.next`
- **THEN** a saída é vazia

#### Scenario: chave Stripe é a publicável
- **WHEN** se lê o valor de exemplo de `NEXT_PUBLIC_STRIPE_KEY` em `packages/frontend/.env.example:16`
- **THEN** ele é vazio ou começa com `pk_`, nunca `sk_` nem `whsec_`

### Requirement: Convivência com Cloudflare e nginx
HSTS SHALL ser definido uma única vez, pelo nginx (`nginx.conf:79`) ou pela Cloudflare, nunca pelo Next. A CSP SHALL
ficar só no Next; a Cloudflare SHALL NOT adicionar CSP, `Permissions-Policy` nem `X-Frame-Options` divergente. HTML com
nonce SHALL NOT ser cacheado pela Cloudflare (nonce em cache anula a proteção); só `/_next/static/*` é cacheável.

#### Scenario: HSTS só uma vez e fora do Next
- **WHEN** se executa `curl -sI http://127.0.0.1:3000/login | grep -ci "^strict-transport-security:"` (Next direto) e
  `curl -skI https://<host>/login | grep -ci "^strict-transport-security:"` (atrás de nginx/Cloudflare)
- **THEN** o primeiro retorna `0` e o segundo retorna `1`

#### Scenario: HTML com nonce não é cacheável
- **WHEN** se executa `curl -skI https://<host>/login | grep -i "^cache-control:"`
- **THEN** o valor contém `private` ou `no-store`, e `cf-cache-status` (se presente) não é `HIT`

### Requirement: Garantias atuais preservadas
A mudança SHALL NOT introduzir `dangerouslySetInnerHTML` (além do `<style>` de `chart.tsx`), SHALL NOT mover o token para
armazenamento acessível por script e SHALL manter `rel` em todo `target="_blank"`.

#### Scenario: nenhuma superfície nova de HTML
- **WHEN** se executa `grep -rn "dangerouslySetInnerHTML" packages/frontend/src`
- **THEN** a única ocorrência é `components/ui/chart.tsx`

#### Scenario: links externos seguros
- **WHEN** se executa `grep -rn 'target="_blank"' packages/frontend/src | grep -v "rel="`
- **THEN** a saída é vazia (verificar linhas multilinha pelo contexto de cada ocorrência)
