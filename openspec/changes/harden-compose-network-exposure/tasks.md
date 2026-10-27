# Tasks

Executor: `devops`. **[HUMANO]** marca o que só o dono faz (senhas reais, certificados, banco existente). Pré-requisito:
`fix-prod-compose-runtime` aplicada (serviço `redis` e healthchecks `wget` já presentes em `docker-compose.prod.yml`).
O grupo 4 também exige `harden-containers-and-nginx` aplicada (TLS no nginx). Nunca `down -v` nem `prune`; usar
valores de teste descartáveis, nunca senhas reais, ao validar. Rodar Node/Docker conforme `docs/DEVELOPMENT.md`.

## 1. Compose de desenvolvimento (devops)

- [ ] 1.1 Escrever `scripts/check-compose-exposure.sh` (shell + `docker compose config --format json` + `node -e` para ler o JSON) que falha se algum `ports[*].host_ip` do `docker-compose.yml` não for `127.0.0.1`, se faltar `REDIS_PASSWORD`/`DB_PASSWORD` obrigatórias, e, para `docker-compose.prod.yml`, se algum serviço além de `nginx` tiver `ports`. Verificar com `bash scripts/check-compose-exposure.sh` falhando agora e passando depois do grupo 4
- [ ] 1.2 Em `docker-compose.yml`, prefixar com `127.0.0.1:` as portas de `postgres`, `redis`, `backend` (`3001` e `9229`) e `frontend`; trocar `DB_PASSWORD` por `${DB_PASSWORD:?defina DB_PASSWORD no .env}` (linha 8, na `DATABASE_URL` da linha 55 e no healthcheck se usar) e `redis` passa a `command: ["sh","-c","exec redis-server --requirepass \"$$REDIS_PASSWORD\""]` com `environment: REDIS_PASSWORD: ${REDIS_PASSWORD:?defina REDIS_PASSWORD no .env}`, healthcheck `REDISCLI_AUTH="$$REDIS_PASSWORD" redis-cli ping`, e `REDIS_URL: redis://:${REDIS_PASSWORD}@redis:6379` no backend. Verificar com `DB_PASSWORD=teste REDIS_PASSWORD=teste docker compose config --format json` mostrando `host_ip` `127.0.0.1` em todas as portas, e sem as variáveis o comando falhando
- [ ] 1.3 Em `scripts/dev.sh`: gerar o `.env` da raiz (ignorado pelo Git) com `DB_PASSWORD` e `REDIS_PASSWORD` aleatórios em hex quando não existir; ao criar `packages/backend/.env` e `packages/backend/.env.docker` a partir dos exemplos, aplicar as mesmas senhas; na linha ~73 deixar de imprimir a URL com senha (mostrar host, porta e banco e "senha no .env"). Verificar com `bash scripts/dev.sh docker` num clone de teste: saída sem `://usuario:senha@` e `ls .env` existente
- [ ] 1.4 Documentar o volume existente em `docs/DEVELOPMENT.md` e `docs/DOCKER.md`: a senha só vale em volume novo; para volume antigo usar `ALTER USER` via `docker compose exec postgres psql` ou pôr a senha antiga no `.env`; nunca `down -v` sem decisão do dono. Verificar com `grep -n -i "ALTER USER" docs/DEVELOPMENT.md docs/DOCKER.md` mostrando o procedimento
- [ ] 1.5 Subir o dev com valores de teste e conferir o isolamento e o Redis autenticado. Verificar com `docker compose ps --format "{{.Name}} {{.Ports}}"` sem `0.0.0.0`, `docker compose exec redis redis-cli ping` respondendo `NOAUTH`, e `curl -s http://127.0.0.1:3001/api/v1/status` com `"redis":"up"`

## 2. Produção: Postgres e senhas (devops; senhas reais são HUMANAS)

- [ ] 2.1 Em `docker-compose.prod.yml`, remover `ports` do `postgres` (linhas 11-12), trocar `${POSTGRES_PASSWORD:-postgres}` por `${POSTGRES_PASSWORD:?defina POSTGRES_PASSWORD}` na linha 9 e na `DATABASE_URL` do backend (linha 44), e remover `DB_PORT` de `.env.production.example` (linha 10). Verificar com `docker compose -f docker-compose.prod.yml config` falhando sem a variável e, com `POSTGRES_PASSWORD=teste JWT_SECRET=<16+chars-de-teste> REDIS_PASSWORD=teste`, `config --format json` sem `ports` no `postgres`
- [ ] 2.2 [HUMANO] Em qualquer produção já em uso: definir `POSTGRES_PASSWORD` forte (hex, 24+ bytes) e aplicar com `ALTER USER` antes de reiniciar o stack, porque trocar a variável não muda a senha do volume existente. Verificar com `docker compose -f docker-compose.prod.yml exec backend wget -qO- http://127.0.0.1:3001/api/v1/status` mostrando `"database":"up"` depois da troca
- [ ] 2.3 Trocar `.env.production.example` (linhas 6 e 9) e `docs/DEPLOY.md` (linha 137 e ~329) por placeholders (`<DEFINA_POSTGRES_PASSWORD>`), mencionando `openssl rand -hex 24`. Verificar com `grep -n -E "postgres:postgres|POSTGRES_PASSWORD=postgres" .env.production.example docs/DEPLOY.md docs/PRODUCTION_SETUP.md` vazio

## 3. Redis com senha em produção (devops)

- [ ] 3.1 No serviço `redis` de `docker-compose.prod.yml` (criado por `fix-prod-compose-runtime`), usar `--requirepass` via `REDIS_PASSWORD` (`${REDIS_PASSWORD:?...}`), healthcheck com `REDISCLI_AUTH`, e no backend `REDIS_URL: redis://:${REDIS_PASSWORD}@redis:6379`; atualizar a literal em `fix-prod-compose-runtime` (cenário "Redis declarado e isolado") se ela ainda estiver aberta. Verificar com `docker compose -f docker-compose.prod.yml config | grep -n REDIS` mostrando a senha por variável e `redis-cli ping` sem senha respondendo `NOAUTH`
- [ ] 3.2 Declarar `REDIS_PASSWORD` em `.env.production.example` (placeholder) e na documentação de variáveis. Verificar com `grep -n REDIS_PASSWORD .env.production.example docs/ENVIRONMENT_VARIABLES.md`

## 4. Produção: só o nginx publica porta (devops; depois de `harden-containers-and-nginx`)

- [ ] 4.1 Confirmar o pré-requisito: `nginx.conf` com `ssl_certificate` ativo e certificado presente em `./ssl`. [HUMANO] fornece o certificado. Verificar com `grep -n "^ *ssl_certificate" nginx.conf` mostrando a diretiva descomentada e `docker run --rm -v "$PWD/nginx.conf:/etc/nginx/nginx.conf:ro" -v "$PWD/ssl:/etc/nginx/ssl:ro" nginx:<versão-fixada> nginx -t` com `syntax is ok` (o `host not found in upstream` só some com o stack no ar; usar `docker compose ... exec nginx nginx -t`)
- [ ] 4.2 Em `docker-compose.prod.yml`, remover `ports` do `backend` (49-50) e do `frontend` (87-88), remover `profiles: ['nginx-optional']` do `nginx` (linha 127) e manter `80:80` e `443:443`; ajustar `NEXT_PUBLIC_API_URL` (linhas 80 e 84) e `.env.production.example:28` para a origem pública do nginx (conferir antes `packages/frontend/src/lib/api.ts`). Verificar com `bash scripts/check-compose-exposure.sh` passando e `docker compose -f docker-compose.prod.yml config --services` listando `nginx`
- [ ] 4.3 Confirmar que o `9229` só existe em dev. Verificar com `grep -n 9229 docker-compose.prod.yml packages/backend/Dockerfile` vazio e `grep -c 9229 docker-compose.yml` igual a 1
- [ ] 4.4 Subir o stack de produção com valores de teste. Verificar com `docker compose -f docker-compose.prod.yml ps` mostrando só o `nginx` com portas (`80`, `443`), `curl -s -m 3 http://127.0.0.1:3001` e `curl -s -m 3 http://127.0.0.1:5432` recusados, e o backend `healthy`

## 5. Documentação (devops)

- [ ] 5.1 Atualizar `docs/DEPLOY.md`, `docs/PRODUCTION_SETUP.md`, `docs/DOCKER.md`, `docs/DEVELOPMENT.md` e `docs/ENVIRONMENT_VARIABLES.md`: portas só em loopback no dev, só nginx em produção, backup via `exec postgres pg_dump`, senhas obrigatórias, sem `admin:secret`. Verificar com `grep -n -E ":-postgres\}|:-secret\}|admin:secret|postgres:postgres" docker-compose.yml docker-compose.prod.yml .env.production.example packages/backend/.env.example packages/backend/.env.docker.example scripts/dev.sh docs/DEPLOY.md docs/DOCKER.md docs/ENVIRONMENT_VARIABLES.md` vazio

## Workflow follow-up

`qa` repete 1.5 e 4.4 de forma independente; `devops` registra a análise do que sobrou (firewall do host, cofre de
segredos, acesso remoto ao banco por túnel); arquivar a change só depois de `fix-prod-compose-runtime` e
`harden-containers-and-nginx` estarem arquivadas e da revisão (`openspec archive`).
