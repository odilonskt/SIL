# Tasks

Executor: `devops`. Sem acesso a host de produção real; decisão de deploy automático (#55) e de upgrade de dados do
Postgres (#56) ficam fora desta implementação, só documentadas.

## 1. Alinhar Postgres em 15 (#56)

- [x] 1.1 `docker-compose.yml` (dev): trocar `postgres:16-alpine` por `postgres:15-alpine`. Verificar com
  `grep -n "image: postgres" docker-compose.yml` mostrando `15-alpine`.
- [x] 1.1b `docker-compose.staging.yml`: trocar `postgres:16-alpine` por `postgres:15-alpine`. Verificar com
  `grep -n "image: postgres" docker-compose.staging.yml` mostrando `15-alpine`.
- [x] 1.2 `.github/workflows/backend-deploy.yml`: trocar `image: postgres:16` por `image: postgres:15-alpine`.
  Verificar com `grep -n "image: postgres" .github/workflows/backend-deploy.yml` mostrando `15-alpine`.
- [x] 1.3 Confirmar que `backend.yml` e `continuous-tests.yml` já estão em `15-alpine` (não tocar se já estiverem).
  Verificar com `grep -rn "image: postgres\|postgres:1" docker-compose*.yml .github/workflows` mostrando uma única
  versão maior em todos os arquivos.

## 2. CI de deploy usa migrations versionadas (#56)

- [x] 2.1 Em `.github/workflows/backend-deploy.yml`, job `test-backend`, trocar o passo `yarn prisma:push` por
  `yarn prisma migrate deploy` (mantendo `yarn prisma:generate` antes). Verificar com
  `grep -n "prisma:push\|db push\|migrate deploy" .github/workflows/backend-deploy.yml` mostrando só `migrate
  deploy`.
- [x] 2.2 Confirmar com `grep -n "prisma:push\|db push" .github/workflows/*.yml` vazio em todo `.github/workflows/`.

## 3. Compose de produção aceita imagem publicada (#55)

- [x] 3.1 Criar `docker-compose.prod.image.yml` (override) com o serviço `backend` redefinindo `image:
  ${BACKEND_IMAGE:-ghcr.io/odilonskt/projeto-feedback-prod-backend:latest}` e removendo `build` (override não
  precisa repetir as outras chaves; Compose faz merge). Verificar com `docker compose -f docker-compose.prod.yml -f
  docker-compose.prod.image.yml config -q` saindo com 0 e `docker compose -f docker-compose.prod.yml -f
  docker-compose.prod.image.yml config | grep -A3 "^  backend:"` mostrando `image:` e sem `build:`.
- [x] 3.2 Confirmar que sem o override `docker-compose.prod.yml config` continua com `build:` no backend (nenhuma
  regressão no fluxo atual). Verificar com `docker compose -f docker-compose.prod.yml config | grep -A2
  "^  backend:"` mostrando `build:`.
- [x] 3.3 Documentar em `docs/DEPLOY.md`: como usar o override para subir a partir de uma imagem publicada, e uma
  seção "Rollback manual" com o passo a passo (`BACKEND_IMAGE=<tag-ou-digest-anterior> docker compose -f
  docker-compose.prod.yml -f docker-compose.prod.image.yml up -d backend`, como descobrir a tag anterior via `gh
  api` ou a UI do GHCR). Verificar com `grep -n -i "rollback\|BACKEND_IMAGE" docs/DEPLOY.md` mostrando as duas
  menções.
- [ ] 3.4 Deixar explícito no PR (não em código) que o deploy automático real — workflow que conecta num host,
  troca a tag em produção e roda healthcheck pós-deploy — fica pendente da decisão do dono sobre o host, secrets e
  ambiente com aprovação. Nada a verificar por comando; é texto do PR.

## Workflow follow-up

`verifier` roda `docker compose config -q` dos dois arquivos (com e sem override) antes do merge. O upgrade real de
Postgres em produção (se o dono preferir subir para 16 em vez de descer o dev) e o host de deploy automático (#55)
seguem como issues/decisões separadas, não reabertas aqui. Arquivar só após revisão humana.
