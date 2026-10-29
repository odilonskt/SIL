# Workflow de desenvolvimento

Como uma mudança vai da ideia à produção, quem faz cada etapa (pessoa, agente do Claude Code ou CI) e quais
checagens fecham cada etapa. Os agentes ficam em `.claude/agents/`; o fluxo de branches em [GIT_FLOW.md](GIT_FLOW.md).

## Arquitetura em uma tela

```
projeto-feedback-prod/            Yarn 1 workspaces + Nx
├── packages/
│   ├── backend/    NestJS + Prisma + PostgreSQL (+ Redis)   :3001   → agente `backend`
│   ├── frontend/   Next.js (App Router) + Tailwind          :3000   → agente `frontend`
│   └── mcp/        servidor MCP local (stdio), só leitura, usa a API pública do backend
├── openspec/       specs e mudanças propostas (fonte de verdade do "o quê")
├── docs/           um doc por assunto; índice em docs/README.md
├── .github/workflows/  CI e deploy                                  → agente `devops`
├── docker-compose*.yml, nginx.conf, Makefile, scripts/ → agente `devops`
└── .claude/        agents/, skills/, settings.json
```

Dependência permitida: `frontend` e `mcp` falam com o `backend` **só por HTTP** (`/api/v1/...`). Nenhum pacote
importa código de outro. Regra de negócio, papéis, permissões e limites de plano vivem no backend (ver
`CLAUDE.md` da raiz); o frontend só apresenta.

## O fluxo

```
 ideia ──► SPEC ──► DEV ──► QA ──► DEVOPS ──► REVISA ──► PR ──► CI ──► MERGE ──► DEPLOY
 (você)   (main)  backend/  qa     análise    (você)    (você) (GH)  (você)    (você)
                  frontend  │      de ambientes
                     ▲      │ FAIL: qa abre issues e devolve ao dev (máx. 2 rodadas)
                     └──────┘
```

O backlog tem uma issue de acompanhamento (`[tracking]`, #20) com a ordem, as dependências e as decisões em aberto.
O trecho DEV → QA → DEVOPS → REVISA é a skill `agent-flow` (`/agent-flow`): a sessão principal faz o roteamento, cada agente
responde com o seu bloco (`READY FOR QA`, `QA VERDICT`, `DEVOPS VERDICT`, `REVIEW VERDICT`, `SECURITY VERDICT`, `MIGRATION VERDICT`, definidos em `.claude/agents/`).

| # | Etapa | Quem | Saída / porta de saída |
|---|---|---|---|
| 1 | **Spec** | `spec-writer` | `openspec/changes/<nome>/` com proposta, spec delta (cenários verificáveis) e tasks, validado com `openspec validate --strict`; opcionalmente a issue que aponta para ela. Mudança pequena e óbvia pula esta etapa. |
| 2 | **Branch** | você | `feature/*`, `bugfix/*` ou `chore/*` a partir de `develop` (hotfix a partir de `main`). Commits em Conventional Commits (`commitlint.config.js`), validados pelo hook `commit-msg` (husky) e pela CI. |
| 3 | **Implementa** | `backend` e/ou `frontend`, cada um no seu pacote (`devops` se tocar build/CI/Docker) | Código + specs Jest da parte, `type-check` e testes próximos, e o bloco `READY FOR QA`. |
| 4 | **Contrato** | sessão principal | Mudança que cruza pacotes: o backend entrega primeiro a rota/DTO, o frontend consome depois. A sessão principal faz a costura (`lib/api.ts`). |
| 5 | **QA** | `qa` | Testa cada critério de aceite e os casos de borda (permissão, ownership, limites). `FAIL`: abre uma issue por defeito e devolve ao agente dono (máx. 2 rodadas, depois pergunta a você). `PASS`: segue para o devops. |
| 5b | **Ambientes** | `devops` | Analisa dev, Docker, CI e config de produção (env vars, migrations, versões, health). Abre issue por lacuna e termina em `READY` ou `BLOCKED`. Não faz deploy. |
| 5c | **Checagens brutas** | `verifier` (somente leitura) | Quando só se quer rodar e reportar: `build`, `type-check`, `test`, `prisma validate`, `docker compose config -q`, saúde em `/api/v1/status`. |
| 6 | **Revisa** | `reviewer` (somente leitura) + skill `security-review` | Confere a spec, as regras do `CLAUDE.md`, segurança e testes no diff; termina em `REVIEW VERDICT: APPROVE` ou `CHANGES`. Achados são corrigidos pelo agente dono do pacote (conta na rodada máxima). Auth, pagamentos, chaves de API e credenciais de canais sempre passam também pelo agente `security`. |
| 7 | **PR** | você | PR para `develop` (ou `main` em release/hotfix) com o que mudou e como foi verificado. |
| 8 | **CI** | GitHub Actions | Ver a tabela abaixo. PR só entra com CI verde. |
| 9 | **Deploy** | `devops` prepara, você aciona | Backend por Docker/`backend-deploy.yml`; o frontend não tem deploy automático até o Terraform (`infra/`) existir. Migrations rodam antes do tráfego novo. |
| 10 | **Fecha a spec** | `openspec-archive-change` | A mudança vai para `openspec/changes/archive/`. |

## Quem faz o quê

| Agente | Escopo | Não faz |
|---|---|---|
| `backend` | `packages/backend`: módulos NestJS, Prisma, guards, Jest | Mexer em frontend, CI ou Docker; commit; `migrate reset` |
| `frontend` | `packages/frontend`: rotas, componentes, `lib/api.ts`, estilo, i18n (`messages/*.json`) | Regra de negócio no cliente; confiar em papel/ID vindo da UI |
| `spec-writer` | Escreve a change OpenSpec (proposta, spec, tasks) em pt-BR e abre a issue `[ai-task]` que aponta para ela | Código fora de `openspec/`; `openspec archive`; aplicar o label `ai-task` |
| `qa` | Testa contra os critérios de aceite, escreve testes faltantes, abre uma issue `[qa]` por defeito | Corrigir código de produto; aplicar o label `ai-task` |
| `devops` | Workflows, Dockerfiles, compose, nginx, Makefile, `scripts/`, `.env*.example`; analisa ambientes e abre issues `[devops]` | Push, deploy, segredos reais, acessar host de produção, `down -v`, `prune` |
| `verifier` | Roda e reporta: build, testes, compose, curl, E2E | Corrigir qualquer coisa |
| `reviewer` | Revisa o diff contra a spec e as regras do repo; devolve achados ordenados por gravidade | Corrigir qualquer coisa; abrir issue; commit |
| `security` | Auditoria defensiva somente leitura de um módulo ou fluxo (authz, throttling, segredos, SSRF, sessões); `SECURITY VERDICT` | Corrigir qualquer coisa; testar contra hosts que não sejam `localhost` |
| `migrations` | `schema.prisma` e migrations: ordem expand/contract, perda de dados, reverso; `MIGRATION VERDICT` | Editar migration já criada; `migrate reset`/`deploy`; tocar fora de `prisma/` |
| `planner` | Plano ordenado de pacotes, agentes, paralelismo e decisões humanas; `PLAN READY` | Editar qualquer coisa; planejar mudança de um pacote que já tem spec |
| `business-rules` | Dono das regras de negócio; confere spec/diff e mantém `docs/BUSINESS_RULES.md`; `RULES VERDICT` | Escrever fora desse arquivo; inventar regra sem evidência no código ou decisão sua |
| `architect` | Fronteiras de módulo, direção de dependência, ponto de extensão para novo canal/marketplace; `ARCH VERDICT` | Editar qualquer coisa |
| `metrics` | Medição com APIs oficiais do Google (GA4, Search Console), UTM, consentimento, conciliação de cliques; `METRICS VERDICT` | Editar; contar bot como clique; Google Ads sem spec |
| `creative` | Copy por canal e locale, fluxos de automação, limites por canal; `CREATIVE READY` | Editar; publicar sem link e aviso de afiliado; contornar limite de API |
| `media` | Imagem/vídeo por canal (formato, tamanho, alt), segurança da mídia e análise de desempenho por tipo; `MEDIA VERDICT` | Editar; baixar mídia da web; concluir causa com amostra pequena |
| `bots` | Bot do Telegram, bot do Discord e publishers Telegram/Discord/WhatsApp (webhooks assinados, opt-in, templates, limites); bloco `READY FOR QA` | Tocar fora desses caminhos; automação de conta de pessoa; envio em massa |

A sessão principal planeja, decide e faz as edições pequenas ou que cruzam pacotes. Delegue quando o trabalho cabe
em um pacote e passa de ~3 arquivos, ou quando a saída bruta inundaria o contexto.

## Skills por agente

Cada agente carrega só as skills do que ele faz (campo `skills:` do frontmatter em `.claude/agents/`):

| Quem | Skills | Para quê |
|---|---|---|
| `spec-writer` | `openspec-propose`, `openspec-update-change` | Escrever a change e revisá-la quando o plano muda |
| `backend` | `nestjs-seguranca-solid`, `openspec-apply-change` | Segurança, SOLID e DDD no NestJS; executar as tasks da change |
| `frontend` | `vercel-react-best-practices`, `openspec-apply-change` | Performance de React/Next; executar as tasks da change |
| `devops` | `openspec-apply-change` | Executar as tasks da change |
| `qa`, `verifier` | `playwright-cli` | Fluxos de navegador e E2E |
| `frontend` (além das acima) | `frontend-quality` (~40 linhas) | Acessibilidade, responsividade, estados, i18n/RTL, segurança do cliente |
| `qa` (além das acima) | `qa-checklist` (~35 linhas) | Matriz de testes: cenários, regras, bordas de API e UI, evidência, severidade |
| `business-rules` | `business-rules-guide` (~35 linhas) | Formato da regra, onde aplicar, estados, limites, dinheiro, fuso, idempotência |
| `backend`, `reviewer`, `security`, `architect` | leem sob demanda `backend-scalability`, `error-handling`, `security-checklist` (curtas) | Escalabilidade, tratamento de erro e segurança sem pré-carregar |
| `bots` | `chat-bots` (~40 linhas), `openspec-apply-change` | Checklist de webhook, opt-in e limites do Telegram/Discord/WhatsApp |
| `media` | `media-analysis` (~30 linhas) | Checklist de mídia por canal e de análise de desempenho |
| `metrics`, `creative`, `backend` | nenhuma pré-carregada | Leem sob demanda `analytics`/`attribution`, `copywriting`/`social`/`seo-audit`, `prisma-client-api` (vindas de skills.sh, escondidas do modelo) |
| Sessão principal | `agent-flow`, `openspec-explore`, `openspec-sync-specs`, `openspec-archive-change` | Rotear o pipeline, pensar uma ideia, sincronizar e arquivar (as specs principais só mudam ao arquivar) |

- As `openspec-*` são geradas pela CLI (`generatedBy` no frontmatter): `openspec update` as regenera, não edite à mão.
- `vercel-react-best-practices` são regras de React da Vercel Engineering; não têm relação com deploy (trava em
  `skills-lock.json`). Ela e `nestjs-seguranca-solid` ficam `user-invocable-only` em `.claude/settings.json`: não entram
  na lista do modelo, só nos agentes que as pedem.
- Só `agent-flow` e `nestjs-seguranca-solid` são do projeto; skill nova vai para o agente que a usa, não para todos.

## CI por pacote

| Workflow | Roda quando | O que faz hoje |
|---|---|---|
| `backend.yml` | push em `develop`/`feature/**`, PR para `main` | `prisma:generate`, testes, e2e, build; lint e `format:check` em job à parte (**não bloqueiam**, `\|\| true`) |
| `frontend.yml` | idem | build de produção, Lighthouse; lint e `format:check` **não bloqueiam** |
| `mcp.yml` | idem, só se `packages/mcp/**` mudou | type-check, testes e build do MCP |
| `pr-validation.yml` | PR para `main` | Node 22, `prisma:generate`, build e testes do monorepo, lint do backend |
| `backend-deploy.yml` | idem | type-check, lint, `test:cov`; build da imagem Docker; notificação |
| `ai-task.yml` | label `ai-task` numa issue | A IA lê a issue, escreve a spec, implementa e abre o PR (ver seção abaixo) |
| `continuous-tests.yml` | agendado e manual | testes e cobertura de backend e frontend, matriz de versões do Node |

### Lacunas conhecidas (pauta do `devops`)

- Lint do backend e do frontend não é porta de CI em `backend.yml`/`frontend.yml` (`|| true`).
- `backend-deploy.yml` roda `yarn lint`, que no backend usa `--fix`; trocar por `lint:check`.
- `pr-validation.yml` usa `npx eslint`; padronizar em `yarn --cwd packages/backend lint:check`.
- `backend.yml`/`frontend.yml` usam `yarn install` sem `--frozen-lockfile`; `continuous-tests.yml` usa `bun install`.
- Três workflows cobrem o mesmo build (`backend.yml`, `pr-validation.yml`, `backend-deploy.yml`): candidatos a
  consolidar em um workflow reutilizável.

Branch protection recomendada: [../.github/BRANCH_PROTECTION.md](../.github/BRANCH_PROTECTION.md).

## Tarefas por IA: issue = spec = PR

`.github/ISSUE_TEMPLATE/ai-task.yml` + `.github/workflows/ai-task.yml` fecham o ciclo sem terminal:

```
issue (formulário) ──► label `ai-task` ──► ai-task.yml ──► openspec-propose ──► agente do pacote ──► PR ──► CI + revisão humana
 Por quê / O que muda     (só triagem+)      Claude Code      proposta pt-BR       backend/frontend/devops   Closes #N
 Critérios de aceite
```

- Os campos do formulário são a proposta OpenSpec: *Por quê* e *O que muda* viram a proposta, os *Critérios de aceite* viram
  cenários da spec e testes, *Área* escolhe o agente.
- A IA só edita e commita numa branch local: não tem `git push` nem `gh`. O último passo do workflow, com comandos
  fixos, publica a branch `ai/issue-<n>-<run>`, abre o PR para `main` (`Closes #n`) e comenta na issue. Nunca faz merge
  nem deploy. Faltou informação: as perguntas vão como comentário na issue e nenhum PR é aberto.
- Sem `gh` no runner, os defeitos do `qa` e as lacunas do `devops` entram na seção "Achados" do PR, em vez de issues.
- Segredo necessário: `ANTHROPIC_API_KEY` (Settings → Secrets → Actions) e o GitHub App do Claude instalado no
  repositório. Em Settings → Actions → General, marque "Allow GitHub Actions to create and approve pull requests".
- O corpo da issue é tratado como dado, não instrução; o gatilho é o label, que exige permissão de triagem. Proteja a
  `main` com branch protection: a IA ainda roda `yarn test` e pode executar código que ela mesma escreveu.
- Limite conhecido: PR aberto com o token padrão do Actions não dispara outros workflows. Se o CI não rodar no PR da IA,
  trocar por um GitHub App/PAT próprio.

## Regras que o fluxo não relaxa

- Toda rota autenticada e com rate limit; autorização e escopo `where: { userId }` no servidor.
- Variável de ambiente nova: `env.schema.ts` + `.env*.example` + `ENVIRONMENT_VARIABLES.md` na mesma mudança.
- Mudança de `schema.prisma`: migration versionada + `prisma:generate`; nunca `migrate reset` fora de dev local.
- Integração com marketplace/canal só por API oficial; se a API não permite, registrar a limitação em vez de contornar.
- `yarn lint` do backend reescreve arquivos; para só checar, `lint:check`.

## Receitas

- **Feature pequena só no backend:** branch → `backend` → `verifier` → PR.
- **Feature de ponta a ponta:** spec → `backend` (rota + DTO + spec) → `frontend` (tela + i18n) ‖ `devops` (env/CI se
  precisar) → `verifier` (inclui E2E) → `security-review` → PR.
- **Mudança de infra:** `devops` → `verifier` (`compose config -q`, build da imagem) → PR; o deploy é seu.
- **Hotfix:** `hotfix/*` a partir de `main` → agente do pacote → `verifier` → PR para `main` e `develop`.
