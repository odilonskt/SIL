# Workflow de desenvolvimento

Como uma mudança vai da ideia à produção, quem faz cada etapa (pessoa, agente do Claude Code ou CI) e quais
checagens fecham cada etapa. Os agentes ficam em `.claude/agents/`; o fluxo de branches em [GIT_FLOW.md](GIT_FLOW.md).

## Arquitetura em uma tela

```
SIL/            Yarn 1 workspaces + Nx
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
| 5 | **QA** | `qa` | Testa cada critério de aceite e os casos de borda (permissão, ownership, limites). `FAIL`: abre uma issue por defeito e devolve ao agente dono (máx. 2 rodadas, depois pergunta a você). `PASS`: segue para o devops. **Obrigatório** quando a mudança toca auth/sessão, dados escopados por usuário, credenciais ou chaves, API pública, migrations/enums ou pagamentos. Mudança só de texto, estilo ou teste vai direto para o `verifier` (type-check, test, build). Reteste de defeito: continue o mesmo agente (`SendMessage`), sem spawn novo. |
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
| `appsec` | Varre o repositório inteiro atrás de falhas e entrega achados numerados por gravidade; `APPSEC VERDICT` | Corrigir qualquer coisa; testar o app rodando (é do `pentest`) |
| `devsecops` | Corrige os achados do `appsec` e a segurança da entrega (workflows, imagem, segredos, IAM, alertas), com teste | Alterar nuvem, segredos ou configuração do GitHub sem aval; commit sem pedido |
| `mercado-pago` | Pagamentos no Mercado Pago (provedor, checkout, webhook) e o que resta da saída da Stripe | Mudar preço; usar credencial de produção; criar objeto no Mercado Pago sem aval |
| `migrations` | `schema.prisma` e migrations: ordem expand/contract, perda de dados, reverso; `MIGRATION VERDICT` | Editar migration já criada; `migrate reset`/`deploy`; tocar fora de `prisma/` |
| `canais` | Módulos de canal do backend: `zapi` (Baileys), `offer-monitor`, `telegram-bot`, `discord-bot`, publishers, `bot-templates` | Frontend; remover a API oficial do WhatsApp; desligar limite anti-banimento; commit |
| `nextjs` | `packages/frontend` em nível de framework: Server/Client Components, cache, `proxy.ts`, Server Actions, metadata, v16 | Estilo ou copy só (é do `frontend`); mexer em `.claude/skills/`; `next build`/`yarn test` |
| `automacoes` | Composer, campanhas, publicação agendada, conectores de canal e de marketplace, sales-post, filas de envio | Spam ou envio em massa; burlar limite ou CAPTCHA; mudar regra de opt-in; `.claude/skills/` |
| `privacidade` | LGPD no código: direitos do titular (exportação, exclusão com exceções de retenção aprovadas), registro de consentimento e de aceite por versão, revogação, retenção e eliminação | Decisão jurídica (é do dono e de advogado); apagar dado sem teste e sem aval; editar migration já criada |
| `email` | Envio de e-mail (`shared/mail`): transacional e de marketing, fila, supressão de bounce e reclamação, `List-Unsubscribe`, textos em 7 idiomas | Registro DNS (SPF, DKIM, DMARC é do dono: a lista sai na resposta); envio real de teste; mandar marketing sem consentimento |
| `ia` | Recursos de LLM: prompt, sanitização de entrada, validação de saída, `stop_reason`, `max_tokens`, retry, teto de custo | Chamada real à API (gasta dinheiro); enviar PII ou userId ao modelo; publicar texto truncado |
| `ux` | Fluxo, formulário, erro, estado vazio, confirmação, preço e cancelamento antes do pagamento, formatos pt-BR | Padrão escuro; prometer o que o produto não faz; mudar regra de negócio para ajustar tela |
| `ui` | Layout responsivo, escala de espaçamento e tokens, hierarquia, tema escuro, RTL, movimento reduzido | Copy e fluxo (é do `ux`); lógica de componente; valor fixo fora dos tokens |
| `seguranca` | Correção e endurecimento de segurança no front (`packages/frontend`: cabeçalhos, CSP, cookies, XSS, redirect, postMessage, upload) e back (`packages/backend`: validação, ownership, rate limit, SSRF, assinatura de webhook, criptografia, logs) | Auditoria final (é do `security`); `.env` real; afrouxar CSP, guard ou throttle para passar teste; `yarn.lock`; migrations já criadas |
| `seo` | Páginas públicas: metadata, sitemap, robots, hreflang, JSON-LD, Open Graph, copy de landing dentro das regras de claim | Dashboard (`noindex`), lógica de produto, pagamentos; cloaking, texto de concorrente, páginas em massa, avaliação falsa; mudar roteamento de idioma sem aval do dono |
| `filas` | Filas BullMQ, processors, schedulers e opções de job nos módulos (analytics, automation, campaigns, mail, offer-monitor...) | Lógica de pagamento (é do `stripe`); frontend; commit |
| `pr-writer` | Rascunha a mensagem de commit e o corpo do PR em `.claude/tmp/` e valida com commitlint | `git commit`, `push`, `gh pr create` |
| `ambiente` | Worktree com junctions, e-mail/Mailpit, :3001, Redis, cache do Yarn truncado, Node | Rodar suítes (é do `verifier`); editar `.env` real; `down -v`, `prune` |

A sessão principal planeja, decide e faz as edições pequenas ou que cruzam pacotes. Delegue quando o trabalho cabe
em um pacote e passa de ~3 arquivos, ou quando a saída bruta inundaria o contexto.

## Skills por agente

Cada agente carrega só as skills do que ele faz (campo `skills:` do frontmatter em `.claude/agents/`):

| Quem | Skills | Para quê |
|---|---|---|
| `spec-writer` | `openspec-propose`, `openspec-update-change` | Escrever a change e revisá-la quando o plano muda |
| `backend` | `nestjs-seguranca-solid`; `nestjs-docs` e `prisma-docs` só para mecânica do framework e do banco | Segurança, SOLID e DDD no NestJS; ciclo de requisição, injeção, testes e v11 vindos da doc oficial (as tasks vêm de `openspec/changes/<nome>/tasks.md`, lido direto) |
| `frontend` | `vercel-react-best-practices`; `nextjs-docs`, `tailwind-docs`, `next-intl-docs` (cada uma só na tarefa dela) | Performance de React/Next; mecânica do Next 16, Tailwind v4 e next-intl vinda da doc oficial, com a seção "No SIL" de cada uma (as tasks vêm de `tasks.md`, lido direto) |
| `devops` | (nenhuma) | As tasks vêm de `tasks.md`, lido direto |
| `security` | `backend-security`; `http-status-audit` só quando o escopo toca códigos HTTP, redirect, cookie, CORS, `/status` ou nginx (ambas lidas sob demanda) | Checklist por superfície, anti-padrões `BR-XXX` do catálogo e `SECURITY VERDICT`; o `reviewer` e a sessão principal usam `/backend-security` e `/http-status-audit` |
| `qa`, `verifier` | `playwright-cli` | Fluxos de navegador e E2E |
| `privacidade` | `lgpd-docs`, `criptografia-docs`, `pesquisa-web` | Artigo citado; prazo só com fonte oficial; o que é decisão do dono fica numa lista |
| `email` | `email-docs`, `lgpd-docs`, `bullmq-docs`, `pesquisa-web` | Requisito de remetente da fonte oficial com data; DNS fica para o dono |
| `ia` | `ia-docs`, `owasp-docs`, `pesquisa-web` | Modelo e preço só como a página oficial confirma, com data |
| `ux` | `ux-br-docs`, `next-intl-docs`, `a11y-docs`, `pesquisa-web` | Heurística ou norma com fonte; "confirmar com advogado" onde couber |
| `ui` | `ui-responsivo-docs`, `tailwind-docs`, `a11y-docs` | Breakpoint e escala da fonte oficial; largura, tema e idioma não testados ficam dizendo |
| `seguranca` | `nestjs-seguranca-solid`, `backend-security`, `owasp-docs`, `criptografia-docs`, `webhooks-docs`, `lgpd-docs`, `pesquisa-web` | Regra com fonte e data; criptografia só com o que a skill confirma |
| `seo` | `seo-docs`, `pesquisa-web` (Google, Bing, Open Graph, schema.org, Next.js metadata), `a11y-docs` | Checagem técnica no código; o que o dono faz no Search Console e no Bing fica numa lista, sem promessa de ranking |
| `nextjs` | `nextjs-docs`, `tailwind-docs`, `a11y-docs`, `pesquisa-web` (busca na web quando a skill não cobre) | Next 16 da doc oficial, com versão e data; o que não confirmou vai em "Não verificado" |
| `automacoes` | `whatsapp-disparo`, `canais-whatsapp`, `pesquisa-web` (política e limite atual da plataforma) | Regras de canal do repo e números de custo/limite conferidos na página oficial, com data |
| `filas` | `bullmq-docs`; `nestjs-seguranca-solid/references/filas-jobs.md` | Opções de job, schedulers e shutdown da doc oficial; revalidação e idempotência |
| `migrations` | `prisma-docs` (`migrate.md`, `schema.md`) | migrate dev vs deploy, `--create-only`, shadow DB, ações referenciais |
| `qa` | `a11y-docs` além da `playwright-cli` | Checklist WCAG 2.2 e padrões ARIA em tela |
| `canais` | `canais-whatsapp`; `whatsapp-disparo` só na seção do canal | Mapa dos módulos, regras de opt-in e anti-banimento (lidas sob demanda) |
| `pr-writer` | `commit-pr` | Commit que passa no commitlint e PR com Verificado / Não verificado |
| `ambiente` | `debug-ambiente`, `worktree-leve`, `teste-leve` (uma por problema) | Diagnóstico por sintoma, worktree sem `yarn install`, execução sem travar o PC |
| `verifier` | também `teste-leve` | Workers, RAM livre e flag do Jest por pacote |
| Sessão principal | `agent-flow`, `openspec-explore`, `openspec-sync-specs`, `openspec-archive-change` | Rotear o pipeline, pensar uma ideia, sincronizar e arquivar (as specs principais só mudam ao arquivar) |

- As `openspec-*` são geradas pela CLI (`generatedBy` no frontmatter): `openspec update` as regenera, não edite à mão.
- `vercel-react-best-practices` são regras de React da Vercel Engineering; não têm relação com deploy (trava em
  `skills-lock.json`). Ela, `nestjs-seguranca-solid`, `backend-security` e `http-status-audit` ficam
  `user-invocable-only` em `.claude/settings.json`: não entram na lista do modelo, só nos agentes que as pedem.
- Só `agent-flow`, `nestjs-seguranca-solid`, `backend-security` e `http-status-audit` são do projeto; skill nova vai
  para o agente que a usa, não para todos. As duas de auditoria não são pré-carregadas: o agente lê o `SKILL.md`
  (5-6 KB) e só as seções do `checklist.md` que o diff toca.

## MCP de desenvolvimento (`tools/dev-mcp`)

Servidor MCP stdio, local e somente leitura, só para subagentes (não é o `packages/mcp` de afiliados). Fica fora de
`packages/`, dos workspaces e das imagens Docker, sem dependência própria (usa SDK, `zod` e `typescript` da raiz).

- `change_status(name?, next?)`: `x/y` de `tasks.md`, próximas tasks abertas com "Verificar com", agente executor do
  grupo e próximo passo do agent-flow.
- `run_check(package, kind, filter?)`: `type-check`/`test`/`lint`/`build` de `backend`/`frontend`/`mcp` (allowlist
  fixa; o `lint` do backend roda `lint:check`); devolve exit code, só as falhas e o caminho do log em
  `os.tmpdir()/dev-mcp/`.
- `repo_outline(path)`: assinaturas de um `.ts`/`.tsx`, sem corpos. Recusa caminhos fora do repo, `.env*` e o resto da
  denylist.

Carregado por `mcpServers` no frontmatter de `backend`, `frontend`, `qa`, `verifier` e `devops`; a sessão principal não
o carrega (sem `.mcp.json`). Testes: `node --test "tools/dev-mcp/*.test.mjs"`. Remover: apagar `tools/dev-mcp/`, o bloco
`mcpServers` e os `mcp__dev-mcp__*` de `tools:` desses cinco agentes.

## CI por pacote

| Workflow | Roda quando | O que faz hoje |
|---|---|---|
| `pr-validation.yml` | PR para `main`/`develop`, push em `develop` | Portão único, jobs em paralelo com cache do yarn, só nas áreas tocadas (`Escopo do PR`: backend, frontend, mcp; raiz, lockfile ou CI rodam tudo; só documentação não roda lint, teste nem build). `Regras do tipo de tarefa` (PR para `develop`): `feat`/`fix` com código pedem teste (label `sem-teste` libera), `docs` e `test` não saem do próprio escopo, `ci` não muda código de pacote. `Evidência visual` (workflow próprio, `pr-evidence.yml`): só PR que muda tela pede imagem no corpo; backend, mcp, docs e testes passam sem (label `sem-captura` libera o resto). Jobs: `Commits semânticos`, `Lint` (backend `lint:check` e frontend bloqueiam), `Type Check` (backend, frontend, mcp), `Testes` (cobertura + mcp), `Build` (+ `prisma validate`). `Validação de PR` agrega os bloqueantes. Consultivos: `yarn audit` e dependency review |
| `backend.yml` | mudou `packages/backend/**`, `nx.json` | só o extra: testes e2e com Postgres |
| `frontend.yml` | mudou `packages/frontend/**`, `nx.json` | só o extra: Lighthouse (consultivo) |
| `codeql.yml` | PR, push em `main`, semanal | CodeQL `javascript-typescript` | Só roda com a variável de repositório `CODEQL_ENABLED=true` (exige Code scanning ativo; em repo privado é o GitHub Code Security, pago).
| `backend-deploy.yml` | idem | type-check, lint, `test:cov`; build da imagem Docker; notificação |
| `ai-gemini-gate.yml` | PR (antes do CI) e fim do CI (depois) | O Gemini (Google) revisa o diff, comenta a correção sugerida (uma pessoa aplica) e aprova com o CI verde; nunca dá push nem faz merge ([ADR 0001](adr/0001-portao-gemini-sem-push.md)). Segredos `GEMINI_API_KEY` e, opcional, `GATE_PUSH_TOKEN`. Script em `.github/scripts/gemini-gate.mjs` |
| `automerge.yml` | label `automerge` em PR para `develop`; fim do CI e do portão Gemini | Squash automático só quando todos os checks estão verdes e o portão Gemini aprovou o commit atual; nunca em `main`. Regras em `.github/scripts/automerge.mjs` |
| `continuous-tests.yml` | agendado e manual | testes e cobertura de backend e frontend, matriz de versões do Node |

### Lacunas conhecidas (pauta do `devops`)

- `yarn audit` acusa vulnerabilidades high;
  `format:check` na raiz reprova 637 arquivos (não é porta). Zerar cada dívida e promover o job a bloqueante.
- `backend-deploy.yml` roda `yarn lint`, que no backend usa `--fix`; trocar por `lint:check`.
- `continuous-tests.yml` usa `bun install`; `backend-deploy.yml` repete o build do backend.
- Sem varredura de segredos (gitleaks) e sem `openspec validate` (CLI não é devDependency).

Branch protection recomendada: [../.github/BRANCH_PROTECTION.md](../.github/BRANCH_PROTECTION.md).

## Templates de issue e PR

Issues usam os formulários em `.github/ISSUE_TEMPLATE/` (`feature.yml`, `bug.yml`, `chore.yml`; `ai-task.yml` segue disponível).
Todos pedem versão, área, BR-, critérios de aceite, "Como validar" (obrigatório), validação de entrada, segurança e, se
chamar modelo, tratamento de IA. O PR espelha isso em "Validação e segurança" (`.github/pull_request_template.md`).

## Tarefas por IA: issue = spec = PR

> **Desativado:** o workflow `ai-task.yml` (e o `ai-comment.yml`, resposta a `@claude` no PR) foi removido do CI/CD, que passou a usar só o Gemini, que não faz tarefa por issue. O texto abaixo descreve o fluxo antigo; o histórico do git guarda os arquivos.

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

## Fila do MVP por versão (`mvp-queue`)

Para construir o produto por versões (v1/MVP, depois v1.1, v1.2, v1.3, v2...), a sessão principal roda o skill
`mvp-queue`: pega a próxima issue, passa pelo `agent-flow` e, ao terminar, chama a próxima. Subagentes não chamam
uns aos outros; o laço é do roteador, e a fila é um script (zero tokens):

```bash
node .claude/hooks/triage-issues.js --next 3   # JSON: próximas acionáveis (versão menor primeiro; defeito antes de pronta)
node .claude/hooks/triage-issues.js --list     # fila inteira por versão, com as que já têm dono e as decisões do dono
node --test .claude/hooks/triage-issues.test.js
```

- **Fora da fila:** issue com dono (comentário "Em andamento", PR aberto ou já mergeado que a cita: a issue só fecha na
  `main`), pergunta ao dono (`tipo:decisao`, "(decisão)" no título) e bloqueada por outra issue aberta ou por algo externo.
- **Antes de gastar um agente** o roteador confere no código se a issue já foi resolvida (várias foram) e comenta a evidência.
- **PR** só se o usuário autorizou na sessão (`Refs #n`); **merge** só com pedido explícito. Teto de 2 rodadas dev-QA, depois
  a pergunta objetiva vai para a issue e o laço segue.
- **Economia de tokens:** modo econômico por padrão; `verifier`/`revisor` em haiku, `spec-writer`/`qa` em sonnet; saída
  volumosa vai para o `verifier`; skills (`nestjs-seguranca-solid`, `vercel-react-best-practices`, `playwright-cli`,
  `openspec-*`) são lidas **sob demanda** pelo agente, nunca pré-carregadas (cada uma tem de 7 a 23 KB). Skills de
  terceiros novas só entram pinadas em `skills-lock.json` (change `lock-agent-supply-chain`).
- **Limite de uso:** erro 429 interrompe os agentes no meio; o trabalho fica salvo. Não relance em cascata: retome
  com `SendMessage` ao mesmo agente depois do reset.

## Coordenação entre sessões simultâneas

Mais de uma sessão do Claude Code (ou qualquer outro agente) pode estar trabalhando neste repositório ao mesmo
tempo, cada uma em seu próprio worktree. Antes de começar um item do backlog:

1. **Verificar se já tem gente nisso.** `git ls-remote --heads origin | grep -i "<slug-da-change>"` e
   `gh pr list --search "<número-da-issue>"`. Achou branch ou PR com o mesmo tema: não duplique, continue a
   conversa na issue/PR existente ou escolha outro item.
2. **Avisar que começou.** `gh issue comment <n> --body "Em andamento, branch <nome>"` na issue do item antes de
   investir tempo nele, para outra sessão não pegar o mesmo.
3. **Nome de branch = slug da change/issue.** `hotfix/<slug>`, `feat/<slug>`, `fix/<slug>` etc. (prefixo conforme
   `GIT_FLOW.md`), nunca um nome genérico — é o que torna a colisão visível no `git ls-remote`.
4. **Um worktree por item**, em `/home/odilon/SIL/wt-<slug>` (convenção já usada neste repo). Nunca editar o
   checkout principal (`SIL/`) nem o worktree de outra sessão.
5. **Bug ou CI quebrado que não é da sua mudança** (ex.: um teste já quebrado em `main` antes de qualquer PR):
   corrija num hotfix pequeno e separado, e comente isso na issue/PR afetada, em vez de deixar cada sessão
   redescobrir e tentar corrigir o mesmo problema em paralelo.
6. **`git stash` é compartilhado** entre todos os worktrees da mesma árvore de repositório. Nunca `git stash` /
   `git stash pop` crus; prefira um commit WIP, ou `git stash push -u -m "<tag-única>"` e restaure com
   `git stash apply <sha>` (nunca `pop`).
7. **Merge continua manual**, decidido pelo dono do produto. Nenhuma sessão roda `gh pr merge` por conta própria,
   mesmo com CI verde.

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
