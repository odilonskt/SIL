# Tasks

Executor: `devops`. Rodar Node/Docker conforme `docs/DEVELOPMENT.md`; nunca `down -v` nem `prune`.

## 1. Redis no compose de produção

- [x] 1.1 Em `docker-compose.prod.yml`, adicionar o serviço `redis` (`redis:7-alpine`, `command: ["redis-server", "--appendonly", "yes"]`, volume `redis_data:/data`, healthcheck `redis-cli ping`, `restart: unless-stopped`, rede `feedback-network`, sem `ports`) e declarar o volume `redis_data`. Verificar com `docker compose -f docker-compose.prod.yml config -q` (sem erro) e `docker compose -f docker-compose.prod.yml config --services` listando `redis`
- [x] 1.2 No serviço `backend`, definir `REDIS_URL: redis://redis:6379` em `environment` e adicionar `redis: condition: service_healthy` em `depends_on`. Verificar com `docker compose -f docker-compose.prod.yml config | grep -n "REDIS_URL"` e leitura do `depends_on`

## 2. Healthchecks sem curl

- [x] 2.1 Trocar o healthcheck do backend por `wget -qO- http://127.0.0.1:3001/api/v1/status` (busybox, já na imagem; `wget` sai com erro em 503) e o do frontend por `wget -q --spider http://127.0.0.1:3000`, sem tocar nos Dockerfiles. Se `wget` não existir na imagem, a alternativa é `node -e "fetch(...)"` (Node 22 tem `fetch`); não instalar curl no estágio `production`. Verificar com `docker compose -f docker-compose.prod.yml config | grep -c curl` retornando 0
- [x] 2.2 Garantir que o caminho do backend seja `/api/v1/status` uma única vez, coordenando com `fix-dev-environment` task 1.3 (marcar a 1.3 como feita ao aplicar). Verificar com `grep -n "api/health" docker-compose.prod.yml` vazio

## 3. Validação integrada

> Sandbox sem daemon Docker acessível (`docker ps` falha): 3.1-3.3 exigem runtime real e ficam **pendentes de
> validação humana**. Confirmado estaticamente: `docker compose -f docker-compose.prod.yml config -q` passa, `config
> --services` lista `redis`, `REDIS_URL` presente no `environment` do backend, `depends_on.redis.condition:
> service_healthy` presente, e contagem de `curl` no config renderizado é `0`. `verifier` ou um humano com Docker
> funcionando deve rodar 3.1-3.3 antes do merge.

- [ ] 3.1 Subir `JWT_SECRET=<valor-de-teste-com-16+-chars> docker compose -f docker-compose.prod.yml up -d --build postgres redis backend` e esperar o `start_period`. Verificar que `docker compose -f docker-compose.prod.yml ps` mostra os três `healthy` e `curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:3001/api/v1/status` imprime `200`
- [ ] 3.2 Derrubar só o Redis (`docker compose -f docker-compose.prod.yml stop redis`). Verificar que `curl -s http://127.0.0.1:3001/api/v1/status` responde 503 com `"redis":"down"` e que o backend passa a `unhealthy`; depois `start redis` e confirmar a volta a `healthy`
- [ ] 3.3 Subir o frontend (`up -d --build frontend`). Verificar que `ps` mostra `frontend` `healthy`; se não ficar, registrar a causa (suspeita: `COPY` do estágio `production` do frontend) como issue `[devops]`, sem expandir esta change

## 4. Documentação

- [x] 4.1 `docs/DEPLOY.md` e `docs/PRODUCTION_SETUP.md`: incluir `redis` na lista de serviços de produção e a nota de que ele não é publicado no host. Verificar com `grep -n -i redis docs/DEPLOY.md docs/PRODUCTION_SETUP.md` mostrando a menção

## Workflow follow-up

`verifier` repete 3.1 e 3.2 de forma independente; `devops` abre issues para o que ficou fora de escopo (senha do Redis,
porta do Postgres em produção, `REDIS_URL` obrigatório em produção, `COPY` do frontend); arquivar a change só após
revisão (`openspec archive`).
