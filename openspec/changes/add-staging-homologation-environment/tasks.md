# Tasks

Executor: `devops` em todos os grupos. Sem Docker daemon nem host de staging neste ambiente: `docker compose config`
funciona sem daemon e é a validação padrão aqui; tasks marcadas **[HUMANO]** só podem ser verificadas com um host real
e ficam registradas como pendência no PR, não bloqueiam esta change. Nunca `down -v`, nunca `prune`, nunca editar
`docker-compose.yml`/`docker-compose.prod.yml`/`nginx.conf` (são de dev/produção, fora do escopo desta change).

## 1. `docker-compose.staging.yml`

- [ ] 1.1 Criar `docker-compose.staging.yml` com os serviços `postgres` (`postgres:16-alpine`, volume
  `postgres_staging_data`, sem `ports`, `POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?defina POSTGRES_PASSWORD em
  .env.staging}`), `redis` (`redis:7-alpine`, `--appendonly yes`, volume `redis_staging_data`, sem `ports`),
  `backend` (`image` + `build` com `target: production`, `JWT_SECRET: ${JWT_SECRET:?defina JWT_SECRET em
  .env.staging}`, `DATABASE_URL` montada com a senha da variável acima, `REDIS_URL: redis://redis:6379`, porta
  `${STAGING_BACKEND_PORT:-3101}:3001`), `frontend` (`image` + `build`, porta
  `${STAGING_FRONTEND_PORT:-3100}:3000`), rede `feedback-staging-network` nomeada e volumes nomeados. Verificar com
  `POSTGRES_PASSWORD=x JWT_SECRET=0123456789abcdef docker compose -f docker-compose.staging.yml config -q` saindo `0`
- [ ] 1.2 Healthchecks do `backend` e do `frontend` com `wget` (sem `curl`), `depends_on: condition: service_healthy`
  em cadeia (`backend` depende de `postgres`+`redis` saudáveis; `frontend` depende de `backend` saudável). Verificar
  com `grep -c curl docker-compose.staging.yml` retornando `0` e `grep -n "service_healthy" docker-compose.staging.yml`
  mostrando as três ocorrências
- [ ] 1.3 Serviço `nginx` opcional (`profiles: ['nginx-optional']`), imagem `nginx:latest`, monta `nginx.staging.conf`
  (ver grupo 2) como `/etc/nginx/nginx.conf:ro`, portas `${STAGING_HTTP_PORT:-8080}:80` (sem HTTPS nesta change: ver
  `design.md` D5). Verificar com `docker compose -f docker-compose.staging.yml config --profiles` listando
  `nginx-optional` e `config --format json` (com as variáveis obrigatórias) mostrando `services.nginx.ports` com
  `8080`
- [ ] 1.4 Conferir que nenhum nome de rede/volume/porta padrão colide com `docker-compose.yml` nem
  `docker-compose.prod.yml`. Verificar com: `docker compose config --format json`,
  `POSTGRES_PASSWORD=x JWT_SECRET=x docker compose -f docker-compose.prod.yml config --format json` e
  `POSTGRES_PASSWORD=x JWT_SECRET=0123456789abcdef docker compose -f docker-compose.staging.yml config --format json`,
  comparando `.networks`, `.volumes` e `.services[].ports[].published` dos três — nenhuma interseção

## 2. `nginx.staging.conf`

- [ ] 2.1 Criar `nginx.staging.conf`: mesmos `upstream frontend`/`upstream backend` e zonas de rate limit de
  `nginx.conf`, um único `server { listen 80; }` com os mesmos `location /`, `location /api/`, `location /health` e
  cabeçalhos de segurança do bloco HTTPS de `nginx.conf`, sem bloco `443`/`ssl_certificate`. Verificar com
  `nginx -t -c "$(pwd)/nginx.staging.conf"` se houver `nginx` instalado localmente, senão
  `grep -c "ssl_certificate" nginx.staging.conf` retornando `0`

## 3. `.env.staging.example`

- [ ] 3.1 Criar `.env.staging.example` na raiz, com as variáveis que `docker-compose.staging.yml` de fato lê do
  ambiente (`POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `JWT_SECRET`, `JWT_EXPIRATION`, `CORS_ORIGIN`,
  `LOG_LEVEL`, `NEXT_PUBLIC_API_URL`) mais `STAGING_BACKEND_PORT`, `STAGING_FRONTEND_PORT`, `STAGING_HTTP_PORT`,
  `STAGING_BACKEND_IMAGE`, `STAGING_FRONTEND_IMAGE` (comentadas, default já no compose). Não repetir `NODE_ENV`,
  `NEXT_PUBLIC_ENV`, `APP_PORT`, `DB_PORT`, `SSL_CERT_PATH`/`SSL_KEY_PATH` de `.env.production.example`: os dois
  primeiros são fixos no compose (ver `design.md` D1), não há porta de Postgres publicada (D4) nem TLS ainda (D5).
  Comentário no topo: "NUNCA copiar segredo ou dado de produção para cá; dados descartáveis". Verificar com
  `comm -12 <(grep -oE '^[A-Z_]+=' .env.production.example | sort -u) <(grep -oE '^[A-Z_]+=' .env.staging.example |
  sort -u)` mostrando pelo menos `POSTGRES_PASSWORD`, `JWT_SECRET`, `JWT_EXPIRATION`, `CORS_ORIGIN`, `POSTGRES_DB`,
  `POSTGRES_USER` em comum, e `grep -c "^STAGING_" .env.staging.example` retornando pelo menos `3`

## 4. `.github/workflows/staging.yml`

- [ ] 4.1 Job `validate-compose`: checkout, roda `docker compose -f docker-compose.staging.yml config -q` com
  `POSTGRES_PASSWORD`/`JWT_SECRET` de teste em `env:`. Verificar com
  `python3 -c "import yaml,glob;[yaml.safe_load(open(f)) for f in glob.glob('.github/workflows/*.yml')]"` sem erro
- [ ] 4.2 Jobs `build-backend-image` e `build-frontend-image` (`needs: validate-compose`): mesma sequência de
  `build-backend` em `backend-deploy.yml` (`docker/setup-buildx-action`, `docker/login-action`,
  `docker/metadata-action`, `docker/build-push-action`), **mesmos SHAs já fixados nesse workflow** (copiar, não
  reinventar), tag `staging` + `staging-<sha curto>`, `permissions: { contents: read, packages: write }` só nesses
  jobs. Verificar com `grep -c "uses:.*@[0-9a-f]\{40\}" .github/workflows/staging.yml` igual ao nº de `uses:` de
  action de terceiro (sem tag solta `@v\d`)
- [ ] 4.3 Job `check-staging-secrets` (`needs: [build-backend-image, build-frontend-image]`): compara
  `secrets.STAGING_HOST`/`secrets.STAGING_SSH_KEY` via `env:` (nunca em `if:` direto), grava `configured` em
  `GITHUB_OUTPUT`, emite `::warning::` citando `docs/STAGING.md` quando ausente. Verificar com
  `grep -n "GITHUB_OUTPUT" .github/workflows/staging.yml` presente e `grep -n "secrets\." .github/workflows/staging.yml`
  mostrando o uso só dentro de `env:`, nunca dentro de `if:`
- [ ] 4.4 Job `deploy-staging` (`needs: check-staging-secrets`, `if: needs.check-staging-secrets.outputs.configured ==
  'true'`): escreve a chave SSH em `$RUNNER_TEMP` com `chmod 600`, roda por `ssh`/`scp` nativos (sem Action de
  terceiro nova, ver `design.md` D2) um script remoto que atualiza o checkout para `origin/develop`, `docker compose
  -f docker-compose.staging.yml pull && up -d` e `docker compose -f docker-compose.staging.yml exec -T backend npx
  prisma migrate deploy`. Nunca ecoa a chave nem a monta em `run:` interpolado. Verificar com `grep -n "STAGING_SSH_KEY"
  .github/workflows/staging.yml` aparecendo só dentro de `env:`, e `grep -c "appleboy\|ssh-agent" .github/workflows/staging.yml`
  retornando `0`
- [ ] 4.5 Checar que nenhum job aprova/mergeia PR e que o gatilho é `push` em `develop`. Verificar com
  `grep -niE "pr merge|pr review|approve" .github/workflows/staging.yml` vazio e
  `python3 -c "import yaml; d=yaml.safe_load(open('.github/workflows/staging.yml')); print(d[True]['push']['branches'])"`
  mostrando `['develop']`

## 5. Documentação

- [ ] 5.1 Criar `docs/STAGING.md` (formato de `docs/DEPLOY.md`): o que é staging, o fluxo `develop → build → valida →
  deploy condicional`, a lista completa de secrets (obrigatórios e opcionais) e onde configurá-los, como provisionar o
  host na mão (Docker + Compose, usuário SSH, clonar `develop` em `STAGING_PATH`, copiar `.env.staging.example`),
  aviso de dados descartáveis, e a frase "o merge para `main`/`develop` continua sempre manual". Verificar com
  `grep -n "STAGING_HOST\|STAGING_SSH_KEY\|sempre manual" docs/STAGING.md` mostrando as três ocorrências
- [ ] 5.2 `docs/DEPLOY.md`: acrescentar uma seção curta "Staging" linkando `docs/STAGING.md`. Verificar com
  `grep -n "STAGING.md" docs/DEPLOY.md`
- [ ] 5.3 `docs/GIT_FLOW.md`: na tabela/trecho de branches, acrescentar a linha mapeando `develop` → staging
  (automático) ao lado de `main`/tag `v*` → produção. Verificar com `grep -n -i staging docs/GIT_FLOW.md`
- [ ] 5.4 `docs/README.md`: nova linha na tabela "Deploy e infraestrutura" apontando para `docs/STAGING.md`.
  Verificar com `grep -n "STAGING.md" docs/README.md`

## 6. Validação integrada **[HUMANO — precisa de host real]**

- [ ] 6.1 **[HUMANO]** Provisionar o host de staging (Docker + Compose), criar o usuário SSH, clonar o repositório em
  `STAGING_PATH` na branch `develop`, copiar `.env.staging.example` para `.env.staging` com segredos reais de
  staging. Verificar com `ssh <user>@<host> docker compose -f <path>/docker-compose.staging.yml config -q` saindo `0`
  no próprio host
- [ ] 6.2 **[HUMANO]** Configurar os secrets no GitHub (`STAGING_HOST`, `STAGING_SSH_KEY` e os opcionais). Verificar
  com `gh secret list` mostrando `STAGING_HOST` e `STAGING_SSH_KEY`
- [ ] 6.3 **[HUMANO]** Fazer um push de teste em `develop` (ou re-rodar o workflow) e conferir o run completo: build
  das duas imagens, deploy via SSH, `prisma migrate deploy` sem erro, `curl http://<staging-host>:8080/api/` (ou porta
  configurada) respondendo. Verificar com `gh run list --workflow=staging.yml --limit 1` mostrando `completed
  success` e `curl -s -o /dev/null -w "%{http_code}" http://<staging-host>:<porta>/api/v1/status` retornando `200`
- [ ] 6.4 **[HUMANO, opcional]** Apontar um subdomínio de staging e emitir certificado TLS, depois trocar
  `nginx.staging.conf` para servir HTTPS (mesmo padrão de `harden-containers-and-nginx` em produção). Fora do
  escopo desta change; abrir uma change nova se e quando o domínio existir.

## Workflow follow-up

`verifier` repete os comandos estáticos dos grupos 1-5 (`docker compose config -q`, `grep`, parse de YAML) de forma
independente, sem host real. `devops` abre uma issue `[devops]` por lacuna encontrada (ex.: secret faltando, porta
colidindo). `reviewer`/`security` conferem que a chave SSH nunca é logada e que nenhum job de `staging.yml` tem
permissão de escrita em Pull Requests. Arquivar a change só depois que o grupo 6 (host real) for concluído ou
explicitamente adiado pelo dono (`openspec archive`, feito pelo dono, não pela IA).
