## Why

O frontend não envia nenhum header de segurança por conta própria, e uma URL de imagem escolhida por terceiros vai
direto para um `<img src>`. Quem sente: todo usuário logado (script injetado, clickjacking e rastreio por imagem não
têm barreira) e o dono, que depende de um nginx que nem existe em desenvolvimento e Docker de desenvolvimento.

Verificado nos arquivos:

- **Sem CSP nem Permissions-Policy em camada alguma.** `packages/frontend/next.config.ts` (linhas 1-17) não define
  `headers()` nem `poweredByHeader`. O `nginx.conf:78-82` (na raiz) só tem HSTS, `X-Content-Type-Options`,
  `X-Frame-Options: SAMEORIGIN`, `X-XSS-Protection` (obsoleto) e `Referrer-Policy`. Em desenvolvimento
  (`docker-compose.yml:87` publica a porta 3000 direto) e em qualquer deploy sem nginx não há nem `X-Frame-Options`.
- **`<img src>` aceita qualquer esquema.** `z.url()` do `zod` aceita qualquer esquema válido, não só `https:`:
  `products/product-form-dialog.tsx:66` valida o campo e `:348-349` renderiza a prévia; `affiliate-links/affiliate-link-form-dialog.tsx:237-238`
  e `products/products-list.tsx:314-315` renderizam `imageUrl` vindo da API; `lib/api.ts:22` (`getAvatarUrl`) trata como
  absoluto qualquer texto que comece com `http` (inclui `httpfoo` e `http://`). O backend valida `imageUrl` com
  `@IsUrl()` sem opções (`products/dto/create-product.dto.ts:25-26,52-53`), que aceita `ftp://` e URL sem protocolo.
  Efeito: quem cadastra um produto (a descrição de catálogo é escrita por terceiros) escolhe o servidor que recebe o IP,
  o `User-Agent` e o `Referer` de quem abrir a lista (pixel de rastreio por imagem) e pode usar `http:` (conteúdo misto).
- **`src/proxy.ts` só decide idioma por IP** (linhas 28-52) e a proteção de rotas é do lado do cliente
  (`AuthProvider`); os dados continuam protegidos pelo backend e o token fica em cookie httpOnly, então isso não é
  bypass de autorização. O `getClientIp` (linhas 8-22) confia em `X-Real-IP` e, se faltar, no último item de
  `X-Forwarded-For`: só o nosso nginx os sobrescreve. Com a porta 3000 publicada (dev) um cliente forja o header;
  impacto limitado ao cookie de idioma.
- **Segundo `proxy.ts` rastreado na raiz do pacote** (`packages/frontend/proxy.ts`, está no Git): `console.log` de
  método e caminho em toda requisição, com `matcher` para `/api` e `/dashboard`. Com a pasta `src/` o Next carrega o
  `proxy.ts` de `src/`; o da raiz é código morto e fonte de log de caminhos.
- **Mensagens de erro do backend são exibidas como vieram** (`lib/errors.ts:9-20`). O React escapa o texto (não há XSS),
  mas qualquer texto interno ou longo que o backend devolva aparece para o usuário.
- O layout raiz já lê o idioma por requisição (`layout.tsx:19`, `getLocale()` → `cookies()`/`headers()` em
  `i18n/request.ts`), então as páginas já são dinâmicas e o nonce por requisição não tira cache estático que exista hoje
  (confirmar no `next build`).

Pontos positivos a preservar (verificados): token em cookie httpOnly com `SameSite` estrito; nenhum open redirect; único
`dangerouslySetInnerHTML` é o `<style>` do gráfico (`components/ui/chart.tsx:96`); todo `target="_blank"` tem `rel`; o
único recurso do navegador usado é `navigator.clipboard.writeText`.

## What Changes

- **CSP com nonce por requisição**, gerada em `src/proxy.ts` (o mesmo arquivo que já existe), com
  `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `script-src` com nonce e
  `strict-dynamic` (sem `unsafe-inline`), `connect-src` com a origem da API (`NEXT_PUBLIC_API_URL`) e `img-src` restrito
  (ver abaixo). Começa em `Content-Security-Policy-Report-Only` num smoke test e passa a `Content-Security-Policy`
  na mesma change, depois da verificação humana (grupo 5 de `tasks.md`).
- **Demais headers pelo `headers()` do `next.config.ts`:** `Permissions-Policy` (câmera, microfone, geolocalização,
  pagamento, USB e afins desligados; `clipboard-write` não é restringido), `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, e `poweredByHeader: false`.
- **Imagens só `https:`:** helper `safeImageUrl` usado nos três `<img>` e em `getAvatarUrl`; `z.url()` das imagens vira
  `https` obrigatório; `referrerPolicy="no-referrer"` nesses `<img>`; `@IsUrl({ protocols: ['https'], require_protocol: true })`
  no DTO de produto do backend (uma linha por DTO, executada pelo `backend`). `img-src`: `'self' data: blob: https:` mais
  a origem da API; decisão e risco residual em `design.md`.
- **Remover `packages/frontend/proxy.ts`** (o da raiz do pacote).
- **`X-Real-IP` só de proxy confiável:** `getClientIp` só lê `x-real-ip`/`x-forwarded-for` quando a variável
  `TRUST_PROXY_HEADERS=true` (ligada só no serviço `frontend` de produção, atrás do nginx); sem ela o idioma cai no
  `Accept-Language`, que já é o fallback.
- **Erros do backend:** `getApiErrorMessage` devolve o texto do backend só para resposta 4xx, com até 200 caracteres,
  e usa o fallback para 5xx ou texto maior.
- **Cookies:** `NEXT_LOCALE` (proxy e `language-switcher.tsx`) e cookie do sidebar com `SameSite=lax` e `Secure` em HTTPS;
  cookie de sessão é do backend (já `httpOnly`, `secure` em produção, `strict`) e não muda.
- **Open redirect:** helper `safeRedirect` (só caminho interno; só `https:` para URLs de provedor). Hoje nenhum
  componente lê `?next=`/`?redirect=`: é proteção preventiva do parâmetro `next` de `register` e de `authorizeUrl`/`checkoutUrl`.
- **`NEXT_PUBLIC_*`:** auditoria sem segredos (só valores públicos) com grep verificável.
- **Cloudflare/nginx:** HSTS uma vez só, fora do Next; CSP só no Next; HTML com nonce não cacheável pela Cloudflare.
- **Decisões registradas (não inventadas):** (a) CSP em `Report-Only` primeiro, depois imposta: já é D6/tasks 5.x;
  (b) HSTS não vai no Next: fica com nginx/Cloudflare (decisão do dono se será um ou outro); (c) o repositório não
  documenta Cloudflare, então o que há na Cloudflare precisa ser conferido por humano (task 7.5).
- **Nota de processo:** pedido original era a change `harden-nextjs-security`; como esta change já cobria CSP/headers,
  foi estendida em vez de duplicada. Os docs do Next em `node_modules/next/dist/docs/` não foram localizados neste
  ambiente (busca vazia): a leitura obrigatória do `AGENTS.md` deve ser feita pelo `frontend` antes da task 4.1.
- Fora de escopo: proteção de rotas no servidor (checar o cookie no `proxy.ts`): é mudança de UX e o backend já protege os
  dados; lista de hosts permitidos para imagens (inviável sem um registro dos CDNs dos marketplaces); proxy de imagens
  pelo backend (SSRF e banda); HSTS e TLS (`harden-containers-and-nginx`); relatório de violação de CSP em endpoint
  (infraestrutura nova); `'unsafe-inline'` em `style-src` é mantido (design D3).

## Capabilities

### New Capabilities
- `frontend-security-headers`: respostas do frontend com CSP por nonce, Permissions-Policy e anti-clickjacking em
  qualquer ambiente; imagens externas só por `https`; IP de cliente só de proxy confiável.

### Modified Capabilities
<!-- nenhuma: `openspec/specs/` não tem capability de headers -->

## Impact

- `packages/frontend/next.config.ts`, `packages/frontend/src/proxy.ts`, `packages/frontend/proxy.ts` (removido),
  `src/lib/api.ts`, `src/lib/errors.ts`, os três componentes com `<img>`, novos `src/lib/csp.ts` e `src/lib/image-url.ts`
  (com testes), `packages/backend/src/modules/products/dto/create-product.dto.ts` (dois `@IsUrl`).
- Variável nova `TRUST_PROXY_HEADERS` (frontend, runtime do servidor): documentar em `docs/ENVIRONMENT_VARIABLES.md` e
  nos `.env*.example` do frontend; ligar em `docker-compose.prod.yml` no serviço `frontend` (uma linha, mesmo arquivo
  que outras changes editam: `fix-prod-compose-runtime`, `harden-containers-and-nginx`).
- **Coordenação com `harden-containers-and-nginx`:** a CSP **vive só no Next**, porque o nonce muda a cada requisição e
  um valor fixo no nginx quebraria os scripts (ou, somada a outra CSP, interseccionaria as duas). O nginx **não** define
  `Content-Security-Policy` nem `Permissions-Policy` e só repete os demais headers (HSTS é só dele, por ser TLS). Para
  não haver header duplicado, o `X-Frame-Options` do nginx deve ser igual ao do Next (`DENY`) e o `X-XSS-Protection`
  obsoleto deve sair do `nginx.conf`. A verificação final (task 6.2) roda depois das duas changes. Ordem: indiferente
  para o código, mas a verificação por nginx só vale com as duas aplicadas.
- Sem migration. Risco principal: CSP estrita quebra scripts de terceiros que a aplicação ainda não usa ou estilos
  inline novos; por isso o smoke test em modo `Report-Only` antes de impor (task 5).
