# Proposal

## Why

Subir o projeto hoje exige workarounds que não estão no repositório. Um smoke test (`/run`) mostrou que o `docker compose up` não leva o stack até o fim: o backend aponta para a porta errada do Postgres, o healthcheck do backend chama uma rota que não existe (o frontend depende dele e nunca sobe), a porta 6379 do Redis colide com um Redis já presente na máquina, e rodar fora do Docker falha com `P1001` porque `localhost` resolve para IPv6 no Windows. Os arquivos de env têm papéis sobrepostos e os docs se contradizem sobre qual criar. Quem clona o repo precisa redescobrir tudo isso.

## What Changes

- Corrige o `docker-compose.yml`: `DATABASE_URL` do backend usa a porta interna `5432` (e `${DB_NAME}`), o `pg_isready` informa o banco (`-d`), o healthcheck do backend usa a rota real `/api/v1/status`, e as portas publicadas no host de Postgres e Redis passam a ser configuráveis (`POSTGRES_HOST_PORT`, `REDIS_HOST_PORT`) com os mesmos padrões de hoje.
- Separa os envs do backend por papel: `.env` roda no host (URLs com `127.0.0.1`) e `.env.docker` é usado só pelo compose via `env_file`. O `.env.local` do **backend** deixa de existir. **BREAKING** para quem já tem `packages/backend/.env.local`: precisa renomear para `.env.docker`. O `.env.local` do frontend permanece (convenção do Next).
- Ajusta `.env.example` e `.env.docker.example` aos novos papéis, com defaults que casam com o compose, e remove as chaves duplicadas do `.env.example` (`REDIS_URL`, `MAIL_FROM`, `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `MICROSOFT_CALLBACK_URL`), mantendo a ocorrência correta de cada uma.
- Alinha referências de health (`docker-compose.prod.yml`, `scripts/check-deployment.sh`, `scripts/prod.sh`, docs) à rota `/api/v1/status`, sem alterar a rota. O healthcheck do `docker-compose.prod.yml` chama `/api/health`, que também não existe.
- Atualiza `scripts/dev.sh`, `.gitignore` e os docs que mandam criar `.env.local` no backend.
- Limpeza: remove `version:` obsoleto dos compose, troca comentários "Turborepo" por "Nx", substitui o script `both:add` (o `$1` não funciona no Yarn 1, que só anexa os argumentos ao fim do comando) por um script Node sem dependências que adiciona o pacote aos dois workspaces e simplifica `workspaces.packages` para `packages/*`.

## Capabilities

### New Capabilities
- `local-dev-environment`: define como o projeto sobe em desenvolvimento (no host e via Docker Compose): conectividade entre serviços, healthchecks, papel de cada arquivo de env e configuração de portas do host.

### Modified Capabilities
(nenhuma — não há spec de ambiente existente.)

## Impact

- **Docker**: `docker-compose.yml`, `docker-compose.prod.yml` (remoção de `version:` e rota do healthcheck).
- **Env**: `packages/backend/.env.example`, `packages/backend/.env.docker.example`, `.gitignore`; novo arquivo local `packages/backend/.env.docker` (não versionado).
- **Scripts**: `scripts/dev.sh`, `scripts/check-deployment.sh`, `scripts/prod.sh`.
- **Docs**: `docs/DEVELOPMENT.md` (guia único de desenvolvimento), `ENVIRONMENT_VARIABLES.md`, `DOCKER.md`, `DEPLOY.md`, `PRODUCTION_SETUP.md`.
- **Monorepo**: `package.json` (`both:add`, `workspaces`), novo `scripts/both-add.js`.
- **Fora de escopo**: o `.env` local de cada pessoa (gitignored), a rota de health do backend, e a organização dos commits da branch.
