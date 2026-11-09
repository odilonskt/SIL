## Why

Três lacunas independentes no caminho de deploy de produção, todas em HEAD (`develop`), reunidas aqui porque as três
tocam `docker-compose.prod.yml` e seriam revalidadas juntas:

- **#52 — build do frontend ignora `NEXT_PUBLIC_API_URL`.** `docker-compose.prod.yml` (`frontend.build.args`, linhas
  114-116) passa `NEXT_PUBLIC_API_URL` e `NEXT_PUBLIC_ENV` como `build.args`, mas o estágio `builder` de
  `packages/frontend/Dockerfile` (linhas 18-25) não declara nenhum `ARG`: o valor é descartado e o `next build` usa o
  fallback de `packages/frontend/src/lib/api.ts:5` (`http://localhost:3001`), porque variáveis `NEXT_PUBLIC_*` são
  embutidas no bundle do cliente no momento do build, não do runtime. Além disso o formato diverge: `api.ts:55` já
  monta `baseURL: \`${API_BASE_URL}/api/v1\``, mas o default do compose (`http://localhost:3001/api`),
  `.env.production.example:28` e `docs/DEPLOY.md:151,345` usam sufixo `/api`, o que geraria `/api/api/v1` se o valor
  chegasse ao bundle.
- **#53 — uploads e backup sem persistência testada.** `avatar-storage.service.ts:7` grava em
  `process.cwd()/uploads/avatars`; `docker-compose.prod.yml` só declara o volume `postgres_data`, então todo avatar
  enviado some ao recriar o container do backend. Não existe nenhum comando de backup/restore do Postgres
  (`pg_dump`/`pg_restore`) em `scripts/` ou no `Makefile`.
- **#54 — migração roda depois do tráfego, com `sleep` fixo, e engole falha.** `scripts/prod.sh` (`docker_up`,
  linhas ~156-171 em HEAD) sobe o compose, espera `sleep 5` sem relação com o estado real do Postgres, roda
  `exec -T backend npx prisma migrate deploy || print_warning "..."` e termina com `print_success` mesmo se a
  migração falhar. O backend novo pode receber tráfego contra um schema desatualizado, e uma migração quebrada não
  interrompe o deploy.

Quem sente: quem faz deploy (`make deploy` / `scripts/prod.sh docker:up`) e, nos três casos, os usuários finais —
login quebrado (#52), avatares perdidos ou impossibilidade de recuperar o banco após falha de disco (#53), erros de
coluna/tabela ausente logo após um deploy (#54).

## What Changes

1. **Dockerfile do frontend** (`packages/frontend/Dockerfile`, estágio `builder`): declarar `ARG NEXT_PUBLIC_API_URL`
   e `ARG NEXT_PUBLIC_ENV` com defaults, e `ENV` a partir desses `ARG` antes do `yarn build`, para que o valor passado
   em `build.args` chegue ao bundle do cliente.
2. **Formato do valor**: `NEXT_PUBLIC_API_URL` passa a ser só a origem da API (ex.: `http://localhost:3001` ou
   `https://api.exemplo.com`), sem sufixo `/api`, porque `lib/api.ts` já acrescenta `/api/v1`. Ajustar o default em
   `docker-compose.prod.yml` (`build.args` e `environment` do `frontend`), `.env.production.example` e os exemplos em
   `docs/DEPLOY.md`. Fora de escopo: trocar o valor para a origem pública do nginx — isso é a task 4.2 de
   `harden-compose-network-exposure` (ainda não aplicada); esta change só corrige o formato (sem `/api` duplicado),
   não o host.
3. **Volume de uploads**: adicionar um volume nomeado (`backend_uploads`) montado em
   `/app/packages/backend/uploads` no serviço `backend` de `docker-compose.prod.yml`, sobrevivendo a
   `docker compose up --build` e a recriações do container.
4. **Backup/restore do Postgres**: um script (`scripts/db-backup.sh`) com subcomandos `backup` e `restore` usando
   `pg_dump -Fc` / `pg_restore`, mais alvos `make backup` / `make restore`, documentados em `docs/DEPLOY.md`. O
   roteiro de teste do script usa um Postgres **descartável** (container efêmero ou `POSTGRES_DB` alternativo),
   nunca o banco de produção.
5. **Migração bloqueante antes do tráfego**: um serviço dedicado `migrate` em `docker-compose.prod.yml` (mesma
   imagem do backend, `command: npx prisma migrate deploy`, `depends_on: postgres: condition: service_healthy`,
   `restart: "no"`); o serviço `backend` passa a depender de `migrate: condition: service_completed_successfully`.
   Isso faz `docker compose up` esperar a migração terminar com sucesso antes de iniciar o backend e falhar
   (`up` retorna código diferente de zero) se a migração falhar — sem precisar de `sleep`. `scripts/prod.sh`
   (`docker_up`) remove o `sleep 5` e o `exec ... || print_warning`: como o script já roda com `set -e`, a falha do
   `docker-compose ... up -d` (por causa da `migrate` que falhou) agora propaga e interrompe o script.
6. **Documentação**: `docs/DEPLOY.md` e `docs/PRODUCTION_SETUP.md` passam a descrever o volume de uploads, o
   comando de backup/restore e o novo fluxo de migração (`up -d` já aplica migrations; `docker compose run --rm
   migrate npx prisma migrate status` para checar sem aplicar).

### Fora de escopo

- Mover o host de `NEXT_PUBLIC_API_URL` para a origem pública do nginx (task 4.2 de
  `harden-compose-network-exposure`, ainda não aplicada nesta árvore).
- Backup automático agendado (cron/systemd timer) — só o comando manual testável fica pronto aqui; agendamento é
  item futuro do `devops`.
- O estágio `migrator` com `profiles: ['tools']` desenhado em `harden-containers-and-nginx` (tasks 3.1/3.2) teria
  sobreposição com o serviço `migrate` desta change: como aquele spec ainda não foi implementado (checkboxes
  abertos) e esta change precisa do bloqueio automático (não só manual via profile), o serviço `migrate` aqui fica
  **sem** `profiles`, sempre executado por `up`. Quem retomar `harden-containers-and-nginx` deve reconciliar a task
  3.1 com o que esta change já entrega, em vez de recriar o serviço.
- Senha/ACL do volume de uploads além do `chown` já previsto em `harden-containers-and-nginx` 2.1 (usuário não-root).

## Capabilities

### New Capabilities
- `prod-deploy-pipeline`: o build de produção do frontend embute a URL pública da API no formato correto, os dados
  que não existem em outro lugar (uploads, Postgres) sobrevivem a recriações de container e têm backup testável, e
  o backend novo só recebe tráfego depois de uma migração bem-sucedida.

### Modified Capabilities
<!-- nenhuma: openspec/specs/ não tem capability de deploy/compose ainda -->

## Impact

- `packages/frontend/Dockerfile` (estágio `builder`: `ARG`/`ENV` novos).
- `docker-compose.prod.yml` (`frontend.build.args`/`environment`, `backend.volumes`, `backend.depends_on`, novo
  serviço `migrate`, novo volume `backend_uploads`).
- `scripts/prod.sh` (`docker_up`: remove `sleep` e o `|| print_warning` que engolia falha).
- `scripts/db-backup.sh` (novo), `Makefile` (`backup`, `restore`).
- `.env.production.example` (valor de `NEXT_PUBLIC_API_URL` sem `/api`).
- `docs/DEPLOY.md`, `docs/PRODUCTION_SETUP.md` (uploads, backup/restore, fluxo de migração).
- Sem migração de schema do Prisma, sem variável de ambiente nova no `env.schema.ts` (tudo já existente:
  `NEXT_PUBLIC_API_URL`, `POSTGRES_*`).
