## Why

Hoje só existem dois ambientes: dev (`docker-compose.yml`, na máquina do desenvolvedor) e produção
(`docker-compose.prod.yml`, publicado por `backend-deploy.yml` a partir de `main`/tags `v*`). A change
`adopt-gitflow-ci` (já implementada) deixou staging explicitamente fora de escopo: "Fora de escopo: staging, deploy
novo...".

Quem sente: o dono do produto, que hoje só pode testar um PR lendo o diff ou rodando `docker-compose.yml` localmente;
não há como abrir o app no estado exato de `develop` para validar antes de decidir o merge para `main`. Isso cria dois
riscos: (1) bugs só aparecem depois do merge para `main`, quando já é produção; (2) sem um ambiente intermediário, a
tentação é acelerar o merge sem teste manual.

Pedido explícito do dono: um ambiente de homologação (staging) para onde o código de `develop` suba automaticamente e
possa ser testado antes de ir para `main`, **sem merge automático por IA** — o merge continua sempre manual, feito
pelo dono.

Restrição desta change: não existe hoje uma conta/host de staging disponível para provisionar. O trabalho aqui é
deixar a infraestrutura (compose, workflow, documentação) **pronta para ligar** assim que o dono fornecer um host e
configurar os secrets no GitHub — isso é ação humana e fica marcado como tal, não é feito por esta change.

## O que esta change NÃO faz (fronteira importante)

- **Não mergeia nada.** O workflow de staging (`staging.yml`) builda as imagens, valida o compose e, só se os secrets
  de deploy existirem, sincroniza o host de staging com o HEAD de `develop` via SSH. Ele nunca abre, aprova nem
  mergeia PR; o merge de `feat/*`/`fix/*` para `develop` e de `release/*`/`hotfix/*` para `main` continua 100% manual,
  feito pelo dono, do jeito que já é hoje (`docs/GIT_FLOW.md`, `pr-validation.yml`).
- **Não provisiona o host real.** Criar a VM/conta de staging, apontar DNS e emitir certificado TLS são ações do dono
  fora deste repositório; ver "Impact" e `tasks.md` para a lista exata do que fica marcado `[HUMANO]`.
- **Não copia dados de produção.** Staging usa dados descartáveis, nunca um dump de cliente real; `docs/STAGING.md`
  deixa isso explícito.
- **Não duplica o hardening de rede já planejado para produção.** `harden-compose-network-exposure` (change aberta,
  não arquivada) vai tornar o nginx o único ponto de entrada em produção e exigir senha no Redis; esta change de
  staging já nasce com Postgres e Redis sem porta publicada no host (mais estrita que o `docker-compose.prod.yml`
  atual), mas não replica aqui o resto daquele trabalho (senha obrigatória no Redis, por exemplo) para não editar os
  mesmos arquivos em duas changes concorrentes. Fica registrado como possível evolução futura.
- **Não reproduz o bug conhecido do compose de produção.** `fix-prod-compose-runtime` (PR #356, aberto) corrige a
  falta do serviço Redis e os healthchecks com `curl` (que não existe no estágio `production` das imagens) no
  `docker-compose.prod.yml`. O `docker-compose.staging.yml` desta change já nasce com Redis incluído e healthchecks
  sem `curl` (via `wget`, presente no `node:22-alpine` por padrão), em vez de copiar o estado quebrado atual de
  produção.

## What Changes

- **`docker-compose.staging.yml`** (arquivo próprio na raiz, não um override de `docker-compose.prod.yml`): mesmos
  quatro serviços de produção (`postgres`, `redis`, `backend`, `frontend`) mais `nginx` opcional
  (`profiles: ['nginx-optional']`, como em produção hoje), mas com:
  - Nomes de container, rede (`feedback-staging-network`) e volumes (`postgres_staging_data`,
    `redis_staging_data`) exclusivos de staging — nenhum nome em comum com `docker-compose.yml` (dev) ou
    `docker-compose.prod.yml` (prod), para rodar os três ao mesmo tempo no mesmo host sem colisão.
  - Portas default diferentes de dev e produção (backend `3101`, frontend `3100`, nginx `8080`/`8443`), todas
    sobrepuníveis por variável de ambiente.
  - `postgres` e `redis` **sem porta publicada no host** (acesso só por `docker compose exec`); `POSTGRES_PASSWORD` e
    `JWT_SECRET` obrigatórios (`${VAR:?mensagem}`, sem default fraco).
  - `backend` e `frontend` com `image:` apontando para a tag `:staging` publicada no `ghcr.io` por `staging.yml`,
    mais `build:` equivalente para quem quiser buildar localmente sem CI.
  - Healthchecks com `wget` (sem `curl`, que não existe no estágio `production` do Dockerfile).
- **`nginx.staging.conf`** (novo, não reaproveita `nginx.conf` de produção porque ele tem um bloco `listen 443 ssl`
  com `ssl_certificate` comentado — não sobe sem certificado real, problema já registrado em
  `harden-compose-network-exposure`). Versão HTTP-only (porta `8080` por padrão), mesmas regras de rate limit e
  upstreams de `nginx.conf`; TLS fica para quando o dono tiver domínio e certificado (ver `harden-containers-and-nginx`
  para o trabalho de TLS em produção, que pode ser espelhado aqui depois).
- **`.env.staging.example`** (raiz, análogo a `.env.production.example`): mesmas chaves, valores de exemplo
  claramente marcados "NUNCA usar em produção" e vice-versa, nomes de imagem `ghcr.io/<owner>/<repo>-backend:staging`
  e `-frontend:staging`.
- **`.github/workflows/staging.yml`**: dispara em `push` para `develop`.
  1. Valida `docker compose -f docker-compose.staging.yml config -q` com segredos de teste.
  2. Builda e publica `ghcr.io/.../...-backend:staging` e `...-frontend:staging` (reaproveita a sequência de steps de
     `build-backend` em `backend-deploy.yml`: `docker/setup-buildx-action`, `docker/login-action`,
     `docker/metadata-action`, `docker/build-push-action`, mesmas versões/SHAs já fixadas nesse workflow — sem
     duplicar a lógica de teste, que já rodou em `pr-validation.yml` para o PR que gerou esse push em `develop`).
  3. Um job checa se `STAGING_HOST` e `STAGING_SSH_KEY` existem nos secrets do repositório; se não existirem, o job
     seguinte (`deploy-staging`) é pulado com um aviso claro (`::warning::`) e o workflow termina com sucesso (build e
     validação continuam valendo). Isso é intencional: antes do host existir, todo push em `develop` já deixa as
     imagens prontas e o compose validado.
  4. Se os secrets existirem, `deploy-staging` conecta por SSH (sem Action de terceiro: `ssh`/`scp` nativos do runner,
     chave escrita num arquivo temporário do job, nunca logada) no host, atualiza o checkout do repositório para o
     HEAD de `develop`, faz `docker compose -f docker-compose.staging.yml pull && up -d` e roda
     `prisma migrate deploy` no backend.
  - Nenhum passo deste workflow mergeia, aprova ou fecha PR.
- **Documentação**: `docs/STAGING.md` novo (formato de `docs/DEPLOY.md`); `docs/DEPLOY.md` ganha uma seção curta
  apontando para `docs/STAGING.md`; `docs/GIT_FLOW.md` ganha a linha `develop → staging (automático, build+validação;
  deploy só com secrets)` ao lado de `main`/tags `v*` → produção; `docs/README.md` ganha a entrada do novo doc.
- Issue de acompanhamento (`gh issue create`, título `[devops] ...`) apontando para esta pasta, sem o label `ai-task`.

## Capabilities

### New Capabilities
- `staging-environment`: existe um stack Docker Compose de staging isolado de dev e produção, e um workflow que o
  mantém sincronizado com `develop` (build + validação sempre; deploy automático só quando o host estiver
  configurado), sem nunca mergear ou aprovar código.

### Modified Capabilities
<!-- nenhuma: `openspec/specs/` não tem capability de ambientes/staging hoje -->

## Impact

- Novos arquivos: `docker-compose.staging.yml`, `nginx.staging.conf`, `.env.staging.example`,
  `.github/workflows/staging.yml`, `docs/STAGING.md`.
- Arquivos editados: `docs/DEPLOY.md`, `docs/GIT_FLOW.md`, `docs/README.md`.
- Sem migration, sem mudança em `packages/backend/src/config/env.schema.ts` (ver `design.md` sobre por que `NODE_ENV`
  continua só `development|production|test`).
- Segredos novos no GitHub (**ação humana**, Settings → Secrets and variables → Actions): `STAGING_HOST` (obrigatório
  para deploy), `STAGING_SSH_KEY` (obrigatório, chave privada), `STAGING_SSH_USER` (opcional, default `deploy`),
  `STAGING_SSH_PORT` (opcional, default `22`), `STAGING_PATH` (opcional, caminho do checkout no host, default
  `/opt/feedback-staging`), `STAGING_BACKEND_IMAGE`/`STAGING_FRONTEND_IMAGE` (opcionais, só se o nome do pacote ghcr
  divergir do padrão `<repositório>-backend`/`-frontend`). Nenhum é criado por esta change; sem eles, `staging.yml`
  builda e valida mas pula o deploy.
- **Ação humana fora deste repositório**: provisionar a VM/conta de staging (Docker + Docker Compose instalados,
  usuário SSH com permissão de escrever em `STAGING_PATH` e rodar `docker`), clonar o repositório nela na branch
  `develop`, copiar `.env.staging.example` para `.env.staging` com segredos reais de staging (nunca os de produção),
  configurar os secrets do GitHub acima e, se quiser HTTPS, apontar um subdomínio (ex. `staging.seudominio.com.br`)
  para o host e emitir certificado (fora de escopo os passos de TLS em si).
- Coordena com `fix-prod-compose-runtime` (PR #356 aberto: adiciona Redis e remove `curl` dos healthchecks de
  produção) e `harden-compose-network-exposure` (aberta): esta change não edita `docker-compose.prod.yml` nem
  `nginx.conf`, só cria os equivalentes de staging, então não há conflito de arquivo com nenhuma das duas.
