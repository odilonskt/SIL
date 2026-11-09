# 🧪 Staging / Homologação

Ambiente intermediário entre `develop` e produção, para testar manualmente o que está em `develop` antes de decidir o
merge para `main`. Dados descartáveis, nunca um dump ou segredo real de produção. Ver também
`openspec/changes/add-staging-homologation-environment/` (proposta, decisões de design e tasks desta funcionalidade).

## O fluxo

```
push em develop ──► validate-compose ──► build das imagens (ghcr.io, tag :staging) ──► check-staging-secrets
                                                                                              │
                                                                     secrets ausentes ◄───────┤───────► secrets presentes
                                                                     (job pulado, aviso)              deploy-staging (SSH)
```

- **Todo push em `develop` sempre builda e valida**, mesmo sem nenhum host configurado: as imagens ficam publicadas em
  `ghcr.io/<owner>/<repo>-backend:staging` e `-frontend:staging`, e `docker compose -f docker-compose.staging.yml
  config -q` roda com segredos de teste.
- **O deploy automático só roda se os secrets do host existirem** (ver abaixo). Sem eles, o job `deploy-staging` fica
  `skipped` e um aviso (`::warning::`) explica o motivo no resumo do run — o workflow não falha por isso.
- **Nenhum passo deste workflow aprova ou mergeia Pull Request.** O merge de `feat/*`/`fix/*` para `develop` e de
  `release/*`/`hotfix/*` para `main` continua **sempre manual**, feito pelo dono, exatamente como hoje
  (`docs/GIT_FLOW.md`, `.github/workflows/pr-validation.yml`). Staging só testa o que já está em `develop`; ele não
  decide se isso vai para produção.

## O que existe hoje (pronto para ligar) vs. o que falta (ação humana)

Pronto neste repositório:
- `docker-compose.staging.yml`: stack isolado (rede `feedback-staging-network`, volumes `postgres_staging_data` e
  `redis_staging_data`, nenhum nome ou porta padrão em comum com dev ou produção).
- `nginx.staging.conf`: proxy reverso HTTP-only na porta `8080` (sem TLS ainda, ver "TLS" abaixo).
- `.env.staging.example`: template de variáveis.
- `.github/workflows/staging.yml`: build, validação e deploy condicional.

Falta (fora do alcance de um agente de IA neste repositório):
1. **Provisionar o host.** Uma VM (ou conta de outro provedor) com Docker e Docker Compose instalados, acessível por
   SSH, com um usuário dedicado (sugestão: `deploy`) que tenha permissão de rodar `docker` e escrever no diretório do
   checkout.
2. **Clonar o repositório no host**, na branch `develop`, no caminho que você vai configurar em `STAGING_PATH` (ex.
   `/opt/feedback-staging`).
3. **Copiar `.env.staging.example` para `.env.staging` no host**, com segredos **só de staging** (nunca os de
   produção): `POSTGRES_PASSWORD` e `JWT_SECRET` novos, gerados com `openssl rand -base64 32`.
4. **Configurar os secrets no GitHub** (Settings → Secrets and variables → Actions), listados abaixo.
5. **Opcional: DNS + TLS.** Para um domínio de verdade (ex. `staging.seudominio.com.br`) com HTTPS, aponte o DNS para
   o host e gere um certificado (Certbot, por exemplo); depois troque `nginx.staging.conf` para servir HTTPS, do
   mesmo jeito que a change `harden-containers-and-nginx` vai fazer em produção. Até lá, staging é acessado por
   `http://<ip-ou-host>:8080` (ou pela porta que você configurar).

## Secrets do GitHub

| Secret | Obrigatório | Default se ausente | Para quê |
|---|---|---|---|
| `STAGING_HOST` | Sim (para habilitar o deploy) | — | IP ou hostname do servidor de staging |
| `STAGING_SSH_KEY` | Sim (para habilitar o deploy) | — | Chave privada SSH (par com uma chave pública autorizada no host) |
| `STAGING_SSH_USER` | Não | `deploy` | Usuário SSH no host |
| `STAGING_SSH_PORT` | Não | `22` | Porta SSH do host |
| `STAGING_PATH` | Não | `/opt/feedback-staging` | Caminho do checkout do repositório no host |

Sem `STAGING_HOST` e `STAGING_SSH_KEY`, `staging.yml` builda e valida normalmente e pula só o job de deploy — não é
necessário configurar nada para o restante do pipeline funcionar.

## Rodando localmente, sem o workflow

```bash
cp .env.staging.example .env.staging
# editar .env.staging com uma senha e um JWT_SECRET só de staging

docker compose -f docker-compose.staging.yml --env-file .env.staging build
docker compose -f docker-compose.staging.yml --env-file .env.staging up -d

# com o nginx opcional:
docker compose -f docker-compose.staging.yml --env-file .env.staging --profile nginx-optional up -d

# migrations
docker compose -f docker-compose.staging.yml --env-file .env.staging exec -T backend npx prisma migrate deploy

# health check
curl http://127.0.0.1:${STAGING_BACKEND_PORT:-3101}/api/v1/status
```

## Portas padrão (sem colidir com dev nem produção)

| Serviço | Dev (`docker-compose.yml`) | Produção (`docker-compose.prod.yml`) | Staging (`docker-compose.staging.yml`) |
|---|---|---|---|
| Backend | 3001 | 3001 | 3101 (`STAGING_BACKEND_PORT`) |
| Frontend | 3000 | 3000 | 3100 (`STAGING_FRONTEND_PORT`) |
| Postgres | 5433 | 5432 | sem porta publicada |
| Redis | 6379 | sem porta publicada | sem porta publicada |
| Nginx | — | 80/443 (opcional) | 8080 (`STAGING_HTTP_PORT`, opcional, sem TLS) |

Os três compose podem rodar ao mesmo tempo no mesmo host sem conflito de porta, rede ou volume.

## Dados descartáveis

- **Nunca** copie um dump de banco de produção para staging, nem reaproveite segredos de produção (`JWT_SECRET`,
  `POSTGRES_PASSWORD`) lá.
- O volume `postgres_staging_data` pode ser apagado a qualquer momento para recomeçar do zero
  (`docker compose -f docker-compose.staging.yml down` seguido de `docker volume rm postgres_staging_data`; nunca use
  `down -v` por hábito — isso também apagaria `redis_staging_data`, derrubando filas em andamento sem necessidade).
- Se um dia precisar de dados "realistas" para testar, use fixtures/seed anonimizados (`yarn db:seed` ou um script
  próprio) — isso é trabalho futuro, não existe hoje.

## Ver também

- `docs/DEPLOY.md` — deploy de produção.
- `docs/GIT_FLOW.md` — fluxo de branches (`develop` → staging, `main`/tags `v*` → produção).
- `.github/workflows/staging.yml` — o workflow.
- `openspec/changes/add-staging-homologation-environment/` — proposta, decisões e tasks desta funcionalidade.
