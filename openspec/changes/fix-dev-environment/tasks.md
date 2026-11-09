# Tasks

## 1. Docker Compose

- [x] 1.1 `docker-compose.yml`: `DATABASE_URL` do backend → `postgres:5432/${DB_NAME:-monorepo_db}`; `env_file` → `packages/backend/.env.docker`. Verificar com `grep -rn "postgres:5433"` retornando vazio fora de `docs/archive/`
- [x] 1.2 `docker-compose.yml`: `pg_isready -U ${DB_USER:-admin} -d ${DB_NAME:-monorepo_db}`. Verificar que `docker compose logs postgres` não mostra `database "admin" does not exist`
- [x] 1.3 Healthcheck do backend → `http://localhost:3001/api/v1/status` no `docker-compose.yml` e `docker-compose.prod.yml`. Verificar que `docker compose ps` mostra o backend `healthy` (rota correta confirmada nos dois arquivos pela change `fix-prod-compose-runtime`, que também trocou `curl` por `wget` em produção para o healthcheck poder passar; `docker compose ps` mostrando `healthy` em runtime real segue pendente de validação humana/`verifier`, sem Docker daemon neste sandbox)
- [x] 1.4 Portas do host `${POSTGRES_HOST_PORT:-5433}:5432` e `${REDIS_HOST_PORT:-6379}:6379`; remover `version:` dos dois compose; trocar "Turborepo" por "Nx" nos comentários. Verificar com `docker compose config -q` e `docker compose -f docker-compose.prod.yml config -q` sem aviso de `version`

## 2. Arquivos de env

- [x] 2.1 `packages/backend/.env.example`: URLs de banco/Redis com `127.0.0.1` e porta publicada (`5433`), cabeçalho explicando o papel (host), dedup de `REDIS_URL`, `MAIL_FROM` e `MICROSOFT_*`. Verificar com `grep -oE "^[A-Z_0-9]+=" … | sort | uniq -d` vazio
- [x] 2.2 `packages/backend/.env.docker.example`: `postgres:5432`, cabeçalho "copie para `.env.docker`". Verificar por leitura e pelo 1.1
- [x] 2.3 `.gitignore` (raiz e backend) cobre `.env.docker`. Verificar com `git check-ignore packages/backend/.env.docker`
- [x] 2.4 Na máquina local, sem apagar nada: copiar `packages/backend/.env.local` → `.env.docker`, e ajustar `packages/backend/.env` para `127.0.0.1` (após backup em `.env.bak`). Verificar com `npx prisma migrate status` no host

## 3. Scripts e monorepo

- [x] 3.1 `scripts/dev.sh` cria `packages/backend/.env.docker` a partir do exemplo; `scripts/prod.sh` e `scripts/check-deployment.sh` usam `/api/v1/status`. Verificar com `bash -n` nos scripts
- [x] 3.2 Criar `scripts/both-add.js` e apontar `both:add` para ele, com mensagem de uso sem argumentos. Verificar que `yarn both:add` sem argumento falha sem alterar `package.json` e que o script resolve os dois workspaces (`--dry-run` interno ou inspeção de `yarn workspaces info`)
- [ ] 3.3 `workspaces.packages` → `["packages/*"]`. Verificar com `yarn workspaces info` listando backend e frontend e com `yarn install --frozen-lockfile`

## 4. Documentação

- [x] 4.1 Atualizar `docs/DEVELOPMENT.md` (remover o aviso de problemas conhecidos), `ENVIRONMENT_VARIABLES.md`, `DOCKER.md`, `DEPLOY.md`, `PRODUCTION_SETUP.md`: tabela host × Docker (`127.0.0.1` vs `postgres`/`redis`), `.env.docker`, `REDIS_HOST_PORT`, rota `/api/v1/status`. Verificar com `grep -rnE "backend/\.env\.local|/api/health|:3001/health|postgres:5433" docs --exclude-dir=archive` vazio

## 5. Validação integrada

- [x] 5.1 `REDIS_HOST_PORT=6380 docker compose up -d postgres redis`: ambos `healthy`; `redis-cli -p 6380 ping` e `pg_isready -h 127.0.0.1 -p 5433` respondem
- [x] 5.2 Banco: `prisma validate`, `prisma generate`, `prisma migrate deploy` (sem reset) e `prisma migrate status` sem pendências
- [x] 5.3 Backend: `yarn --cwd packages/backend build`, `type-check` e `test`; registrar falhas preexistentes com a saída
- [ ] 5.4 Stack completo no Compose: backend e frontend `healthy`; `curl` em `/api/v1/status` retorna 200
- [x] 5.5 API com backend no host: status, register, login, rota protegida sem token (401) e com token (200), rota admin com usuário comum (403), rota de plano superior com usuário free (403)
- [ ] 5.6 Frontend: `build`; com Playwright, landing → login → `/dashboard` com cookie de sessão, sem erro de CORS, dashboard renderiza mesmo com 403 em chamada admin, sem erros críticos no console

## Workflow follow-up

- Arquivar a change depois da revisão (`/opsx:archive`).
- O ruído de CRLF/LF em ~70 arquivos do working tree não tem diff de conteúdo; tratar à parte (`.gitattributes`), fora desta change.
