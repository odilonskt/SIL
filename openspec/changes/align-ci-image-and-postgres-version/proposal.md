## Why

Duas lacunas de CI/versões, reunidas porque ambas tratam de como o pipeline valida o schema do banco:

- **#56 — três versões de Postgres em quatro lugares.** `docker-compose.yml:4` (dev) usa `postgres:16-alpine`;
  `docker-compose.prod.yml:4` (produção) usa `postgres:15-alpine`; `.github/workflows/backend-deploy.yml:31` usa
  `postgres:16`; `.github/workflows/backend.yml:39` e `continuous-tests.yml:21` usam `postgres:15-alpine`. Além
  disso, `backend-deploy.yml` roda `yarn prisma:generate && yarn prisma:push` (`prisma db push`) em vez de
  `prisma migrate deploy`, então o CI de deploy nunca exercita as migrations versionadas de verdade
  (`packages/backend/prisma/migrations/`, 29 entradas em HEAD).
- **#55 — `backend-deploy.yml` só publica a imagem.** O workflow builda e empurra a imagem para o GHCR (job
  `build-backend`) e o job `notify` só imprime um `echo`; nada no repositório consome essa imagem —
  `docker-compose.prod.yml` usa `build:` a partir do código-fonte, nunca `image: ghcr.io/...`. Não há deploy real
  nem como reverter para uma tag anterior conhecida.

Quem sente: quem faz deploy (schema divergente só aparece em produção; sem rollback documentado) e o dono do
produto (decisão de host pendente).

## What Changes

### Postgres (#56) — decisão tomada nesta spec

Subir a produção para Postgres 16 exigiria um plano real de upgrade de dados (`pg_upgrade` ou dump/restore) porque
o formato de storage do Postgres não é compatível entre major versions — trocar só a tag da imagem perderia o
volume de dados existente ou falharia ao iniciar. Isso é uma decisão de um humano com acesso ao host/volume de
produção, fora do escopo de uma mudança de código. A correção mais segura e sem esse risco é a direção oposta:
**alinhar tudo em Postgres 15** (a versão já usada em produção e na maioria do CI), baixando o compose de
desenvolvimento de 16 para 15 — dev não tem dado de produção a preservar, então não há risco de perda.

- `docker-compose.yml` (dev): `postgres:16-alpine` → `postgres:15-alpine`.
- `docker-compose.staging.yml` (staging, já em `develop`): `postgres:16-alpine` → `postgres:15-alpine`, porque staging
  deve espelhar produção. O spec `add-staging-homologation-environment` (task 1.1) ainda cita `postgres:16-alpine`;
  quem retomá-lo deve usar 15.
- Consequência para dev: volume de dev já criado com Postgres 16 não sobe sob a imagem 15 (formato de dados
  incompatível). Documentado em `docs/DEPLOY.md` (dump do dev, recriar o volume de dev, restaurar).
- `.github/workflows/backend-deploy.yml`: `postgres:16` → `postgres:15-alpine` (mesma tag dos outros workflows).
- `.github/workflows/backend-deploy.yml`: trocar `yarn prisma:push` por `yarn prisma migrate deploy` (mantendo
  `yarn prisma:generate` antes), para exercitar o caminho real de produção.
- Fora de escopo (decisão humana pendente, registrada aqui e não implementada): subir produção para Postgres 16
  via `pg_upgrade`/dump-restore. Se o dono decidir subir em vez de descer, precisa de um plano de migração de dados
  testado contra uma cópia do volume de produção antes de qualquer troca de tag.

### CI/CD de imagem (#55) — escopo possível sem o host de deploy

Decidir o alvo de deploy (host, secrets, ambiente com aprovação) é ação humana explícita pedida pela própria issue;
esta change não escolhe hospedagem nem credencia nada. O que fica pronto, sem precisar do host:

- `docker-compose.prod.yml` ganha suporte a rodar a partir de uma imagem publicada no GHCR em vez de buildar do
  código-fonte: um arquivo de override (`docker-compose.prod.image.yml`) que substitui `build` por
  `image:` em `backend` e em `migrate` (mesma imagem; usa `!reset`, Compose >= 2.24):
  `image: ${BACKEND_IMAGE:-ghcr.io/odilonskt/projeto-feedback-prod-backend:latest}`, usado com
  `docker compose -f docker-compose.prod.yml -f docker-compose.prod.image.yml up -d`. O arquivo principal continua
  com `build:` por padrão (compatível com o fluxo atual de quem não usa o override).
- `docs/DEPLOY.md` ganha uma seção "Rollback manual": como apontar `BACKEND_IMAGE` para uma tag/digest anterior
  conhecido (listado em `gh api` ou na UI do GHCR) e subir de novo com o override.
- O PR desta change deixa explícito que o deploy automático de verdade (workflow que faz SSH/orquestra no host e
  troca a tag em produção) **fica pendente da decisão do dono sobre o host**; nenhum segredo de host é criado ou
  assumido aqui.

### Fora de escopo

- Qualquer automação que conecte o CI a um host real (SSH, Railway/Render/ECS, Terraform) — decisão humana pendente
  (#55).
- Upgrade de dados do Postgres de produção para 16 — decisão humana pendente, só documentada (#56).
- Build/push de imagem do frontend em CI (mencionado na issue #55 como lacuna adicional, mas o escopo de build de
  imagem publicável já existe só para o backend; tratar o frontend é item novo, não pedido nesta issue).

## Capabilities

### New Capabilities
- `ci-image-delivery`: uma única versão maior de Postgres em dev/CI/produção, o CI de deploy exercita
  `prisma migrate deploy`, e `docker-compose.prod.yml` sabe rodar a partir de uma imagem publicada (não só buildar
  do código-fonte), com um procedimento de rollback manual documentado.

### Modified Capabilities
<!-- nenhuma: openspec/specs/ não tem capability de CI/imagem ainda -->

## Impact

- `docker-compose.yml` (dev) e `docker-compose.staging.yml` (versão do Postgres).
- `.github/workflows/backend-deploy.yml` (versão do Postgres do job de teste, `prisma:push` → `migrate deploy`).
- `docker-compose.prod.image.yml` (novo, override opcional).
- `docs/DEPLOY.md` (seção de rollback manual, nota sobre a versão do Postgres).
- Sem migração de schema do Prisma, sem variável de ambiente nova no `env.schema.ts`.
- Decisões humanas pendentes, explícitas no PR: host de deploy real (#55) e, se o dono preferir subir em vez de
  descer a versão do Postgres, o plano de upgrade de dados (#56).
