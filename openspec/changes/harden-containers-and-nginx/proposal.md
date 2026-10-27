## Why

As imagens de produção e o nginx saem com defaults que ampliam o estrago de qualquer falha. Verificado em 2026-10-27
lendo os arquivos (Docker não está rodando nesta máquina, então o comportamento em execução marcado abaixo como
"suspeita" ainda precisa ser confirmado pelo executor):

- **Containers como root.** O estágio `production` de `packages/backend/Dockerfile` (linhas 28-46) e o de
  `packages/frontend/Dockerfile` (linhas 27-43) não têm `USER`: o processo Node roda como root. Uma execução remota de
  código no app vira root dentro do container (e, com um bind mount ou socket mal configurado, no host).
- **Dependências de desenvolvimento na imagem.** Os dois estágios copiam o `node_modules` inteiro do `builder`
  (backend: linhas 35 e 40; frontend: linha 36), com `eslint`, `jest`, `typescript`, o CLI do Nest etc. Mais superfície
  para CVE e imagem maior. O `nohoist` de `package.json:11-12` põe as dependências do backend em
  `packages/backend/node_modules` (611 pacotes no disco, com `.bin/` de `prisma`, `nest`, `tsc` e `eslint`), o que
  sugere que o `node_modules` da raiz (linha 35) nem é necessário no backend; a confirmar na imagem.
- **`nginx.conf`**: escuta `443 ssl http2` (linha 68) mas `ssl_certificate`, `ssl_certificate_key`, `ssl_protocols` e
  `ssl_ciphers` estão comentados (linhas 73-76); não há `server_tokens off` (a versão do nginx aparece em respostas e
  páginas de erro); os headers de segurança (linhas 79-83) não incluem `Content-Security-Policy`.
- **Headers de segurança perdidos nos estáticos.** O `location ~* \.(jpg|...|js|svg|woff2|...)$` (linhas 134-137) declara
  seu próprio `add_header`; no nginx, qualquer `add_header` num bloco **descarta todos** os herdados do nível acima.
  O mesmo vale para `location /health` (linha 123). Resultado: assets e `/health` saem sem HSTS, `nosniff`,
  `X-Frame-Options` e `Referrer-Policy`.
- **Suspeita forte, a confirmar com o nginx no ar:** esse mesmo `location` de estáticos não tem `proxy_pass` nem
  `root`, e um `location` com regex tem precedência sobre o prefixo `/`; logo `/_next/static/*.js`, `*.css` e fontes
  seriam atendidos pelo diretório padrão do nginx (404) em vez de ir ao frontend. Se confirmado, o frontend atrás do
  nginx não carrega seus assets. Corrigir isso faz parte desta change porque o item acima só tem efeito depois.
- **Imagem não fixada:** `docker-compose.prod.yml:113` usa `nginx:latest`; uma atualização de imagem muda o
  comportamento sem aviso e impede reproduzir um deploy. (`postgres:15-alpine`, `redis:7-alpine` e `node:22-alpine` já
  fixam a versão maior; ficam como estão.)
- O `prisma` (CLI) é `devDependency` do backend e `prisma.config.ts` **não** é copiado para a imagem de produção
  (linhas 34-40). Os comandos `npx prisma migrate deploy` de `docs/DEPLOY.md:178` e `:437`, executados dentro do container,
  já dependem de algo que a imagem não tem (suspeita, a confirmar) e quebrariam de vez ao remover devDependencies; ver
  `design.md`.

Quem sente: o dono (impacto de qualquer RCE e de um downgrade de TLS) e quem faz deploy.

## O que vem antes/depois (coordenação)

- `fix-prod-compose-runtime` vem **antes** (healthchecks `wget` e Redis); esta change não os refaz. A `COPY` aninhada do
  estágio `production` do frontend, que aquela change deixou como suspeita (3.3), é resolvida aqui porque o estágio é
  reescrito (a `COPY` de `package.json` da raiz em `WORKDIR /app/packages/frontend` e o `yarn start` dali parecem rodar o
  script `start` da raiz, não o do frontend; a confirmar).
- `harden-compose-network-exposure` mexe no mesmo `docker-compose.prod.yml` (serviço `nginx`: remove o `profiles`). A
  ordem recomendada é: `fix-prod-compose-runtime` → esta change → grupo 4 de `harden-compose-network-exposure`, porque
  tornar o nginx a única porta de entrada exige TLS ativo aqui.
- `harden-frontend-headers-and-csp` (change em elaboração em paralelo) cuida do `Content-Security-Policy` do frontend.
  Esta change **não** define CSP: só centraliza os headers num único arquivo incluído por todos os `location`, para que a
  CSP entre em um lugar só.

## What Changes

- Backend e frontend: estágio `production` com `USER node`, arquivos com `--chown=node:node`, só dependências de
  produção, diretórios graváveis explícitos (`uploads/avatars` do backend, `.next/cache` do frontend).
- Migrações: caminho próprio e documentado que não depende de devDependencies na imagem de runtime (ver `design.md`).
- `nginx.conf`: TLS ativo (cert e chave de `/etc/nginx/ssl`, TLS 1.2 e 1.3, sessão sem tickets), `server_tokens off`,
  `http2 on;` no lugar do parâmetro obsoleto, headers de segurança num snippet incluído por `server` e por **todo**
  `location` que declare `add_header`, e o `location` de estáticos passa a encaminhar ao frontend.
- `docker-compose.prod.yml`: `nginx` em versão fixada e o snippet montado como volume.
- Fora de escopo: CSP (`harden-frontend-headers-and-csp`); portas e senhas (`harden-compose-network-exposure`); obter o
  certificado (ação humana); `read_only` e `cap_drop` nos containers; nginx sem root (`nginx-unprivileged`); fixar por
  digest as outras imagens; `output: 'standalone'` do Next.

## Capabilities

### New Capabilities
- `container-and-nginx-hardening`: imagens de produção não-root e enxutas; nginx com TLS moderno, sem versão exposta e
  com headers de segurança em todas as respostas, em versão fixada.

### Modified Capabilities
<!-- nenhuma em `openspec/specs/` -->

## Impact

- `packages/backend/Dockerfile`, `packages/frontend/Dockerfile`, `nginx.conf`, novo `nginx/security-headers.conf`,
  `docker-compose.prod.yml` (serviço `nginx`, possível serviço `migrate` sob `profiles: ['tools']`), `docs/DEPLOY.md`,
  `docs/PRODUCTION_SETUP.md`, `docs/DOCKER.md`.
- Sem migration de banco e sem variável nova. O certificado e a chave ficam em `./ssl` (ignorado pelo Git pela change
  `add-secret-leak-prevention`) e são fornecidos por quem opera (HUMANO).
- Risco de reversão: voltar à imagem anterior restaura o comportamento root; o TLS exige DNS e certificado válidos.
- Correções de fato frente ao briefing: além do que foi listado, o `location` de estáticos provavelmente nem encaminha ao
  frontend, o `/health` também perde os headers herdados, e as migrações no container dependem de devDependencies.
