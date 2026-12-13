<p align="center">
  <img src="packages/frontend/public/logos/sil/sil-avatar-v2.svg" alt="Logo do SIL: um tucano" width="160">
</p>

<h1 align="center">SIL</h1>

<p align="center"><em>Automação de marketing de afiliados: do produto ao post, sem trabalho manual repetitivo.</em></p>

SaaS de automação de marketing de afiliados (regras de negócio: [`docs/BUSINESS_RULES.md`](docs/BUSINESS_RULES.md);
backlog por versão: [`docs/MVP_BACKLOG.md`](docs/MVP_BACKLOG.md)). O usuário cadastra produtos de marketplaces, gera links de afiliado
por integrações oficiais, cria campanhas e conteúdo, agenda posts automáticos em canais (Telegram, Discord e
outros) e acompanha cliques, publicações e métricas.

> O nome do repositório (`projeto-feedback-prod`) e alguns documentos antigos falam em "feedback". O produto
> real é o de afiliados descrito aqui.

## Propósito

Quem trabalha com afiliados perde tempo copiando links, escrevendo textos e postando em vários canais. O SIL
centraliza isso: o usuário escolhe os produtos, o sistema gera o link de afiliado, ajuda a criar o texto, publica
no horário agendado e mostra os cliques e métricas. O SIL **não promete vendas nem comissões**: ele automatiza o
trabalho e mede o resultado.

## Funcionalidades

- **Produtos e links de afiliado:** cadastro de produtos de marketplaces e geração de links por integrações oficiais, com redirecionamento rastreado.
- **Compositor de conteúdo:** textos de divulgação com modelos e geração por IA, sempre editáveis antes de publicar.
- **Campanhas e automações:** agendamento de posts, horário sugerido e bots prontos ("configure e esqueça").
- **Canais de publicação:** Telegram, Discord e WhatsApp (grupos, via sessão QR própria do usuário, com opt-in e aviso de risco).
- **Monitor de ofertas:** acompanha promoções e termos que o usuário escolher, com limites para proteger o número e a infraestrutura.
- **Métricas:** cliques, publicações e relatórios por produto e canal.
- **Planos e cobrança:** limites por plano (grupos ativos) e pagamento via Stripe.
- **API e MCP:** chaves de API e um servidor MCP somente leitura (`packages/mcp`).
- **Painel multilíngue** (7 idiomas) com tema claro e escuro.

## Como usar (visão do usuário)

1. **Crie a conta** e entre no painel.
2. **Cadastre produtos** dos marketplaces e **gere o link de afiliado** pela integração oficial.
3. **Crie o conteúdo** no compositor (o texto pode ser gerado por IA e editado por você).
4. **Conecte os canais** (Telegram, Discord e WhatsApp, conforme o plano).
5. **Agende os posts** ou monte uma automação (campanhas e bots prontos) e deixe publicar sozinho.
6. **Acompanhe** cliques, publicações e relatórios no painel.

Regras e limites de cada canal: [`docs/BUSINESS_RULES.md`](docs/BUSINESS_RULES.md).

## Telas

Páginas públicas, capturadas em modo escuro (o painel logado não aparece aqui).

| Página inicial | Entrar | Cadastro |
|---|---|---|
| ![Página inicial do SIL](docs/images/home.png) | ![Tela de login](docs/images/login.png) | ![Tela de cadastro](docs/images/cadastro.png) |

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

- Node.js 22 ou superior e Yarn 1.22 (`packageManager: yarn@1.22.22`)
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
