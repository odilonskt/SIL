# SIL — automação de marketing de afiliados

**No ar:** <https://sil.odilon123c-b5f.workers.dev/> · **Pitch:** <https://www.youtube.com/watch?v=7aMGrJ89AFs>

Quem vende como afiliado repete o mesmo trabalho para cada oferta e cada canal: gerar o link, escrever o anúncio, postar
na hora certa e depois descobrir o que foi clicado. O SIL ajuda quem divulga produtos como afiliado a fazer em um painel só o que hoje se faz à mão em várias abas:
**gerar o link de afiliado** pela integração oficial da loja, **montar o anúncio**, **publicar ou agendar** nos canais da
pessoa (Telegram, Discord, grupos de WhatsApp) e ver **cliques e comissões** no painel de afiliado de cada loja. O SIL não promete vendas nem
comissão: a venda e a comissão ficam no painel de afiliados da própria loja.

> Alguns documentos antigos falam em "feedback". O produto é o de afiliados descrito aqui.
> Regras de negócio: [`docs/BUSINESS_RULES.md`](docs/BUSINESS_RULES.md) · backlog por versão: [`docs/MVP_BACKLOG.md`](docs/MVP_BACKLOG.md).

## Como funciona

```mermaid
flowchart LR
  A["1. Credenciais<br/>ID de afiliado por loja"] --> B["2. Link de afiliado<br/>integração oficial da loja"]
  B --> C["3. Compor<br/>modelo de texto + prévia por canal"]
  C --> D["4. Publicar ou agendar<br/>Telegram · Discord · WhatsApp"]
  D --> E["5. Clique no link de afiliado<br/>vai direto para a loja"]
  E --> F["6. Painel de afiliado da loja<br/>cliques e comissões"]
  C -.-> G["Campanhas automáticas<br/>intervalo, aprovação, limite do plano"]
  G --> D
```

1. A pessoa cadastra o **ID de afiliado** (ou as chaves) de cada loja em *Configurações → Credenciais*.
2. Em *Links de afiliado* cola o endereço do produto; o SIL detecta a loja e gera o link pelo adaptador oficial (`marketplace/providers`).
3. Em *Compor* escolhe um modelo de texto e os destinos e vê a prévia de cada canal.
4. Publica na hora ou agenda; as **campanhas** publicam sozinhas no intervalo escolhido, sempre dentro do limite do plano
   e só depois de conferir conta ativa, assinatura e canal autorizado.
5. O link publicado é o de afiliado da própria loja; cliques e comissões aparecem no painel dela. Os links curtos `/r/`
   já publicados continuam redirecionando e contando cliques em Relatórios e Análises.
6. *Relatórios* e *Análises* mostram os cliques dos links curtos antigos; o *Painel* resume tudo e mostra os primeiros passos que faltam.

Além disso: **chat com IA** (pesquisa de produto e tendências com fonte, gera anúncio como rascunho, confirma e desfaz
ações), **Canvas** (API de artes para anúncios, com upload e limite por plano), **bots prontos**, **cupons**, **indicação**,
**monitor de ofertas** com opt-in e **API pública** com chave (`packages/mcp` expõe a mesma API como servidor MCP).

### O que é nosso (e não de terceiros)

- **Pagamento próprio**: planos e assinatura pelo Mercado Pago (checkout, webhook assinado, reembolso), com limites aplicados no
  servidor pelo `PlanAccessService` ([`docs/PAYMENTS.md`](docs/PAYMENTS.md)).
- **Bots próprios**: Telegram e Discord pelo **bot da plataforma** (`/conectar`, sem a pessoa criar bot), ou o bot da
  própria pessoa quando o plano permite; WhatsApp em grupos pelo número da pessoa via QR Code, com termo de risco e limites
  anti-banimento ([`docs/ZAPI_WHATSAPP_GRUPOS.md`](docs/ZAPI_WHATSAPP_GRUPOS.md)).
- Comparação funcional com o concorrente de referência (sem copiar texto, marca ou preços):
  [`docs/ANALISE_FUNCIONAL_DIVULGANINJA.md`](docs/ANALISE_FUNCIONAL_DIVULGANINJA.md).

## Arquitetura

```mermaid
flowchart LR
  U([Navegador]) -->|HTTPS| W["Cloudflare Worker<br/>Next.js 16 via OpenNext"]
  W -->|"proxy /api/v1 e /uploads"| API["API NestJS 11<br/>AWS ECS Fargate"]
  API --> PG[(PostgreSQL<br/>Prisma 7)]
  API --> R[(Redis<br/>filas BullMQ, rate limit, cotas)]
  API --> X["Externos<br/>lojas · Mercado Pago · Telegram · Discord<br/>WhatsApp · Gemini · SMTP"]
  X -->|webhooks assinados| API
```

- **Front** (`packages/frontend`): Next.js 16 App Router, React 19, Tailwind 4, next-intl com **7 idiomas** (pt, en, es, ja,
  ko, zh, ar com RTL), documentação em Fumadocs (`/docs`). Publicado como Worker `sil` na Cloudflare.
- **Back** (`packages/backend`): NestJS 11 com **34 módulos** em `src/modules/` (auth, products, marketplace, affiliate-links,
  composer, campaigns, automation, social-connections, telegram-bot, discord-bot, zapi, offer-monitor, chatbot, canvas,
  payments, analytics, coupons, referrals, support, data-retention, ...). Toda rota é autenticada e tem limite de taxa
  por padrão; dono do recurso sempre no `where`.
- **Dados**: PostgreSQL com Prisma (**80 migrations**), Redis para filas (BullMQ), throttling e cotas.
- **Infra**: AWS (ECS Fargate, RDS, ElastiCache, ALB + WAF, Secrets Manager) com Terraform em `infra/terraform/sil-aws`;
  detalhes em [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md).
- **Qualidade**: CI no GitHub Actions (testes, type check, build, CodeQL, auditoria de dependências, revisão por IA);
  na integração do Demo Day: **5.363 testes no back** e **1.455 no front** passando.
- **Specs**: OpenSpec em `openspec/` (117 changes e specs de domínio); regras de negócio com ID (`BR-...`) em
  [`docs/business-rules/`](docs/business-rules/).

### Organização do monorepo

| Pasta | O que é |
|---|---|
| `packages/backend` | API NestJS + Prisma + PostgreSQL (módulos em `src/modules/`) |
| `packages/frontend` | Next.js (App Router) + React + Tailwind; conteúdo das docs e do blog em `content/` |
| `packages/mcp` | Servidor MCP local (só leitura) sobre a API pública |
| `openspec/` | Especificações (propostas, cenários e tarefas) |
| `docs/` | Documentação; comece por [`docs/README.md`](docs/README.md) |
| `infra/`, `scripts/`, `.github/workflows/` | Terraform, scripts de dev/deploy e CI/CD |

## Telas

| Área | Telas (rota) |
|---|---|
| Público | Início `/`, Preços `/precos`, Entrar `/login`, Cadastro `/register`, Documentação e Tutorial `/docs`, Blog `/blog`, Central de ajuda `/help`, Status `/status`, Privacidade e Termos |
| Painel — Início | Painel `/dashboard` (métricas, plano, bots, primeiros passos, filtro de período) |
| Encontrar ofertas | Produtos `/products` |
| Divulgar | Links de afiliado `/affiliate-links`, Compor `/compose` (publica e agenda), Cupons `/dashboard/coupons` |
| Automatizar | Automações `/automations` (canais, modelos, campanhas, linha do tempo), Bots `/bots` (Telegram, Discord, WhatsApp, prontos) |
| Resultados | Relatórios `/reports`, Análises `/analytics`, Feedback `/feedback` |
| Conta | Configurações `/settings` (Credenciais, Assinatura), Perfil, Notificações, Indicação |
| Ajuda | Tutorial `/docs/tutorial`, Documentação `/docs`, Suporte `/support` (chamados) e chat com IA no painel |
| Administração | `/admin` (usuários, clientes, produtos, bots, modelos de bot, cupons, monitoramento, suporte) e `/staff` |

Páginas públicas, em modo escuro:

| Página inicial | Entrar | Cadastro |
|---|---|---|
| ![Página inicial do SIL](docs/images/home.png) | ![Tela de login](docs/images/login.png) | ![Tela de cadastro](docs/images/cadastro.png) |

## Quem fez o quê (projeto final da Especialização em IA para Devs — PdA)

| Pessoa | Papel | Principais entregas |
|---|---|---|
| Odilon de Campos | Dono do produto, arquitetura, back e infra | Arquitetura e deploy (AWS + Cloudflare), pagamentos (Mercado Pago), bots da plataforma, WhatsApp em grupos, composer que publica e agenda, janela do chat no painel (streaming, roteiros, desfazer), segurança, CI/CD |
| Sérgio Santos | Back — chatbot | Núcleo do agente (loop de ferramentas, tetos), conversa com streaming e cota, pesquisa de produto com fonte, ações com confirmar e desfazer |
| Stella Gonçalves | Front | Logos de canal nas listas de bots, automações e relatórios, gráfico do painel carregado sob demanda, escape do JSON-LD (XSS) |
| Pedro Sousa Freitas | Back — Canvas | Contrato do documento, API de artes com limite por plano, upload com URL assinada |
| Beatriz Nunes | Front — Canvas | Tipos, cliente da API e fixtures do Canvas no front |
| Mateus Felipe | QA | Testes (unitários, API, integração front/back, responsividade em 5 larguras), issues `[qa]`, correções (429, mensagens de credencial e de id/loja inválidos, `__name` em produção), menu na ordem de uso, suporte no painel, tutorial e visual das docs, integração do Demo Day |

Situação honesta no Demo Day: o **Canvas** tem back e cliente prontos e testados juntos (25/25 casos), mas ainda **não tem tela**
no front; o **chat** precisa de `GEMINI_API_KEY` e `CHATBOT_ENABLED=true` para responder em produção.

## Pré-requisitos

- Node.js 24.x (outro major é recusado pelo Yarn) e Yarn 1.22 (`packageManager: yarn@1.22.22`)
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
- Marketplaces e canais usam a API oficial onde ela existe. As exceções (grupos de WhatsApp via Baileys e monitor de
  ofertas em páginas) exigem opt-in, risco declarado e limites de ritmo. Nada de spam ou contorno de limite.
- Agente do chat (prompt, ferramentas e evals): [`docs/CHAT_AGENTE.md`](docs/CHAT_AGENTE.md).
- Para agentes de IA (Claude Code): leia [`CLAUDE.md`](CLAUDE.md).
