# SIL

SaaS de automação de marketing de afiliados (regras de negócio: [`docs/BUSINESS_RULES.md`](docs/BUSINESS_RULES.md);
backlog por versão: [`docs/MVP_BACKLOG.md`](docs/MVP_BACKLOG.md)). O usuário cadastra produtos de marketplaces, gera links de afiliado
por integrações oficiais, cria campanhas e conteúdo, agenda posts automáticos em canais (Telegram, Discord e
outros) e acompanha cliques, publicações e métricas.

> O nome do repositório (`projeto-feedback-prod`) e alguns documentos antigos falam em "feedback". O produto
> real é o de afiliados descrito aqui.

## Estrutura

Monorepo com Yarn workspaces e **Nx**.

| Pasta | O que é |
|---|---|
| `packages/backend` | API NestJS + Prisma + PostgreSQL (módulos em `src/modules/`) |
| `packages/frontend` | Next.js (App Router) + React + Tailwind |
| `docs/` | Documentação; comece por [`docs/README.md`](docs/README.md) |
| `scripts/` | Scripts de desenvolvimento, produção e deploy (`dev.sh`, `prod.sh`, ...) |
| `openspec/` | Especificações (OpenSpec) |
| `.github/workflows/` | CI/CD (testes, validação de PR, deploy) |

## Pré-requisitos

- Node.js 24 ou superior e Yarn 1.22 (`packageManager: yarn@1.22.22`)
- PostgreSQL. Redis para rate limit e filas (BullMQ). Ou Docker, ver [`docs/DOCKER.md`](docs/DOCKER.md)

## Começar

```bash
yarn install
./scripts/dev.sh env                                      # .env da raiz (senhas do compose) e packages/backend/.env; preencha o resto
yarn --cwd packages/backend prisma:generate
yarn db:migrate
yarn dev                                                  # backend :3001 e frontend :3000
```

Variáveis de ambiente: [`docs/ENVIRONMENT_VARIABLES.md`](docs/ENVIRONMENT_VARIABLES.md).

## Comandos (na raiz)

| Comando | O que faz |
|---|---|
| `yarn dev`, `yarn dev:backend`, `yarn dev:frontend` | Desenvolvimento |
| `yarn build` | Build dos dois pacotes (`nx run-many`) |
| `yarn type-check` | `tsc --noEmit` nos dois |
| `yarn test`, `yarn test:cov` | Testes unitários (Jest) |
| `yarn lint:fix`, `yarn format` | Lint com correção e Prettier |
| `yarn db:migrate`, `db:push`, `db:studio`, `db:seed` | Banco (Prisma) |

> **Atenção:** o `lint` do backend roda `eslint --fix` e **reescreve arquivos**. Para só conferir:
> `yarn --cwd packages/backend lint:check`.

Docker e deploy: `make help`, `scripts/prod.sh` e [`docs/DEPLOY.md`](docs/DEPLOY.md).

## Segurança e contribuição

- Segurança: [`SECURITY.md`](SECURITY.md). Toda rota é autenticada e limitada por taxa por padrão.
- Fluxo de branches: [`docs/GIT_FLOW.md`](docs/GIT_FLOW.md). Padrão de código: [`docs/CODE_STANDARDS.md`](docs/CODE_STANDARDS.md).
- Integrações com marketplaces e canais usam **somente APIs oficiais**: nada de scraping, spam ou contornos de limite.
- Para agentes de IA (Claude Code): leia [`CLAUDE.md`](CLAUDE.md).
