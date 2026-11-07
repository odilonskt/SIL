# Tasks

Executor: `devops`. Validar sem daemon Docker real quando necessário (`docker compose config -q`, `bash -n`); marcar
o que depende de runtime real como pendente de verificação humana/`verifier`.

## 1. Build args do frontend (#52)

- [ ] 1.1 Em `packages/frontend/Dockerfile`, estágio `builder`, adicionar `ARG NEXT_PUBLIC_API_URL=http://localhost:3001`,
  `ARG NEXT_PUBLIC_ENV=production` e `ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}` /
  `ENV NEXT_PUBLIC_ENV=${NEXT_PUBLIC_ENV}` antes do `RUN yarn install && cd packages/frontend && yarn build`.
  Verificar com `docker build -f packages/frontend/Dockerfile --target builder --build-arg
  NEXT_PUBLIC_API_URL=https://api.example.test -t frontend-builder-test .` (se houver Docker) e
  `grep -rl "api.example.test" packages/frontend/.next/static` dentro da imagem; sem Docker, ao menos
  `docker build ... --help`/leitura confirma a sintaxe e `bash -n` não se aplica (é Dockerfile, não shell) — anotar
  como pendente de validação com daemon real se não houver.
- [x] 1.2 Ajustar o default de `NEXT_PUBLIC_API_URL` para não ter sufixo `/api`: `docker-compose.prod.yml`
  (`frontend.build.args` e `frontend.environment`, ambas ocorrências), `.env.production.example:28`,
  `docs/DEPLOY.md` (linhas com `NEXT_PUBLIC_API_URL="https://api.example.com/api"`). Verificar com
  `grep -rn 'NEXT_PUBLIC_API_URL.*"/api"' docker-compose.prod.yml .env.production.example docs/DEPLOY.md` vazio e
  `grep -n "NEXT_PUBLIC_API_URL" docker-compose.prod.yml` mostrando o valor sem `/api` no fim.
- [x] 1.3 Conferir que `docker compose -f docker-compose.prod.yml config -q` continua passando depois das mudanças
  1.1/1.2. Verificar com o próprio comando saindo com código 0.

## 2. Volume de uploads (#53)

- [x] 2.1 Em `docker-compose.prod.yml`, serviço `backend`: adicionar `volumes: - backend_uploads:/app/packages/backend/uploads`
  e declarar o volume nomeado `backend_uploads` na seção `volumes` de topo. Verificar com
  `docker compose -f docker-compose.prod.yml config | grep -n uploads` mostrando o mount no `backend` e
  `docker compose -f docker-compose.prod.yml config --volumes` listando `backend_uploads`.

## 3. Backup/restore do Postgres (#53)

- [x] 3.1 Criar `scripts/db-backup.sh` com subcomandos `backup <arquivo>` (`pg_dump -Fc` via
  `docker compose -f docker-compose.prod.yml exec -T postgres pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc`) e
  `restore <arquivo>` (`pg_restore --clean --if-exists -U "$POSTGRES_USER" -d "$POSTGRES_DB"`), `set -euo pipefail`,
  validação de argumentos e mensagem de uso. Verificar com `bash -n scripts/db-backup.sh`.
- [ ] 3.2 Adicionar `make backup ARQUIVO=...` e `make restore ARQUIVO=...` no `Makefile`, chamando o script.
  Verificar com `make -n backup ARQUIVO=/tmp/x.dump` e `make -n restore ARQUIVO=/tmp/x.dump` imprimindo o comando
  sem executar.
- [ ] 3.3 Testar o round-trip contra um banco **descartável** (nunca produção): subir um Postgres efêmero
  (`docker run --rm -d --name pg-backup-test -e POSTGRES_PASSWORD=test postgres:15-alpine`, ou reaproveitar o
  `postgres` do compose de dev com um `POSTGRES_DB` alternativo), popular com uma tabela de teste, rodar `backup`,
  derrubar o container, subir outro vazio e rodar `restore`. Verificar com uma query confirmando os mesmos dados no
  segundo banco. **Pendente de daemon Docker real** se o sandbox não tiver um disponível — registrar isso na
  resposta e pedir que `verifier` ou um humano rode.
- [x] 3.4 Documentar o comando em `docs/DEPLOY.md` (seção de backup) e marcar o checklist "Backup automático" como
  "comando manual disponível; agendamento é item futuro". Verificar com `grep -n -i "db-backup\|pg_dump" docs/DEPLOY.md`.

## 4. Migração bloqueante antes do tráfego (#54)

- [x] 4.1 Em `docker-compose.prod.yml`, adicionar o serviço `migrate`: mesma `build` do `backend` (contexto,
  Dockerfile, `target: production`), `command: ['npx', 'prisma', 'migrate', 'deploy']`, `environment.DATABASE_URL`
  igual ao do `backend`, `depends_on: postgres: condition: service_healthy`, `restart: "no"`, rede
  `feedback-network`, sem `ports`. Verificar com `docker compose -f docker-compose.prod.yml config --services`
  listando `migrate`.
- [x] 4.2 No serviço `backend`, adicionar `migrate: condition: service_completed_successfully` em `depends_on` (sem
  remover `postgres`/`redis`). Verificar com `docker compose -f docker-compose.prod.yml config | grep -n -A3
  "depends_on" ` mostrando os três.
- [x] 4.3 Em `scripts/prod.sh`, função `docker_up`: remover o bloco `sleep 5` + `exec -T backend npx prisma migrate
  deploy || print_warning "..."`; manter só `docker-compose -f docker-compose.prod.yml up -d` (o `set -e` do topo do
  script já propaga a falha). Verificar com `bash -n scripts/prod.sh` e `grep -n "sleep 5\|print_warning.*[Mm]igrat"
  scripts/prod.sh` vazio.
- [x] 4.4 Atualizar `docs/DEPLOY.md` e `docs/PRODUCTION_SETUP.md`: `up -d` já aplica as migrações via `migrate` antes
  do backend subir; manter uma nota de como checar sem aplicar
  (`docker compose -f docker-compose.prod.yml run --rm migrate npx prisma migrate status`). Verificar com
  `grep -n -i "migrate" docs/DEPLOY.md docs/PRODUCTION_SETUP.md` mostrando a nota.
- [ ] 4.5 Testar contra um stack real (pendente de daemon Docker): `docker compose -f docker-compose.prod.yml up -d
  postgres migrate` e confirmar `migrate` sai com 0 (`docker compose ps migrate` → `Exited (0)`); depois quebrar uma
  migração de teste (schema divergente num banco de teste) e confirmar que `up -d` retorna código diferente de zero
  e `backend` não sobe. **Pendente de daemon Docker real** se indisponível — registrar e pedir `verifier`/humano.

## Estado da validação (sandbox sem daemon Docker nem `make`)

Validado estaticamente: `docker compose -f docker-compose.prod.yml config -q`, serviços `postgres migrate backend
frontend`, volume `backend_uploads` montado em `/app/packages/backend/uploads`, `bash -n` em `scripts/prod.sh` e
`scripts/db-backup.sh`, e a lógica de `db-backup.sh` (sucesso, `pg_dump` falho, dump vazio, restore sem
`CONFIRM_RESTORE`, arquivo ausente) com um `docker` simulado. **Pendente de runtime real (verifier/humano):** 1.1
(`docker build` do estágio `builder` + `grep` no bundle), 3.2 (`make -n`, sem `make` no sandbox), 3.3 (round-trip
com Postgres descartável) e 4.5 (migração real, sucesso e falha).

## Workflow follow-up

`verifier` repete 3.3 e 4.5 com Docker real antes do merge. Quem retomar `harden-containers-and-nginx` reconcilia a
task 3.1 daquele spec com o serviço `migrate` já entregue aqui (ver "Fora de escopo" do `proposal.md`). Arquivar só
após `verifier`/revisão humana confirmar 3.3 e 4.5.
