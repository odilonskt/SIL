# Proposal

## Why

Os agentes (`backend`, `frontend`, `devops`, `qa`) leem `docs/` para trabalhar, e vários guias são longos, repetem uns
aos outros e descrevem coisas que o repositório não tem. Contagem com `wc -l` (fora de `docs/archive/`):

| Doc | Linhas | Problema confirmado |
|---|---|---|
| `TESTING.md` | 695 | cobre Vitest, Cypress e Playwright, que não são dependências de nenhum `package.json`; o frontend e o backend usam Jest (`yarn test`, `test:cov`, `test:e2e` com `test/jest-e2e.json`) |
| `CODE_STANDARDS.md` | 656 | copia configuração de ESLint/Prettier que já está nos arquivos de config e erra: cita `packages/backend/.eslintrc.json` (o arquivo é `.eslintrc.js`) e "sem `any` permitido" (o backend define `@typescript-eslint/no-explicit-any: 'off'`); a seção de Git Hooks diz que o Husky "já vem configurado", mas `husky` não está em nenhum `package.json` nem em `node_modules` (existe só a pasta `.husky/` com dois scripts) |
| `PERFORMANCE.md` | 570 | manda instalar Sentry (não é dependência) e repete cache Redis, que é tema de `REDIS_MODELING.md` |
| `DEPLOY.md` | 568 | título "Backend" mas descreve frontend e fluxo de PR; repete `PRODUCTION_SETUP.md` (`scripts/prod.sh` e `docker-compose.prod.yml` aparecem nos dois); manda instalar `yarn@4.0.0` (o repo usa Yarn 1.22.22) |
| `GIT_FLOW.md` | 429 | repete branch/commit/PR que `WORKFLOW.md` e `CODE_STANDARDS.md` também descrevem |
| `IP_SECURITY_IMPLEMENTATION.md` | 341 | ver "Fora de escopo" |
| `REDIS_MODELING.md` | 297 | seções "Future" e exemplos com o nome antigo |
| `PRODUCTION_SETUP.md` | 282 | "resumo da implementação" que duplica o `DEPLOY.md` |
| `SECURITY_ISSUES.md` | 255 | cinco linhas acima do alvo |

Nomes e links, conferidos em `docs/`, `README.md`, `SECURITY.md` e `.github/`:

- O nome antigo "Feedback Pro" ainda aparece em `DOCKER.md` (título), `REDIS_MODELING.md` (2 vezes),
  `SECURITY_ISSUES.md` (título e o domínio de exemplo `api.feedbackpro.local`) e `TELEGRAM_DISCORD_SETUP.md` (5 vezes,
  incluindo o link inventado `https://docs.feedbackpro.local`). O produto é a plataforma de automação de afiliados
  (`README.md`, título "Automação de Afiliados"). O nome do repositório `projeto-feedback-prod` é legítimo.
- Links relativos quebrados hoje: `DEPLOY.md:566` aponta para `TROUBLESHOOTING.md` (não existe, o próprio texto diz "se
  existir") e `IP_SECURITY_IMPLEMENTATION.md` aponta para `./memory/ip-logging-pattern.md` (arquivo da memória
  pessoal do desenvolvedor, não do repositório).
- Correção de um pressuposto: `.github/BRANCH_PROTECTION.md` **existe** (174 linhas) e o link de `WORKFLOW.md:88` para
  ele resolve; nenhum documento atual cita `AUTH.md`. A nota do `docs/README.md` que lista `AUTH.md`,
  `TROUBLESHOOTING.md` e `BRANCH_PROTECTION.md` como "links já quebrados" está desatualizada: só `TROUBLESHOOTING.md`
  (e o link de memória acima) estão quebrados. `BRANCH_PROTECTION.md` só não consta no índice.

## What Changes

- Cada documento de referência de `docs/` (fora de `archive/`) passa a ter no máximo 250 linhas, sem perder informação
  única: o que sai é conteúdo duplicado em outro doc, derivável de arquivo de configuração (link em vez de cópia) ou
  sobre ferramenta que o repositório não usa. O decidido de cada doc está em `design.md`.
- Um tema, um dono: branch/commit/PR em `GIT_FLOW.md`; testes em `TESTING.md`; deploy de produção em `DEPLOY.md`;
  configuração de produção em `PRODUCTION_SETUP.md`; cache e chaves Redis em `REDIS_MODELING.md`. Os outros docs
  apontam por link.
- "Feedback Pro" sai dos docs; o nome do repositório fica.
- Links quebrados corrigidos; todo link relativo de `docs/*.md` resolve.
- `docs/README.md` continua com uma linha por documento, ganha a linha de `.github/BRANCH_PROTECTION.md` e perde a nota
  obsoleta sobre links quebrados.
- Fora de escopo: `docs/archive/` (não editar), `IP_SECURITY_IMPLEMENTATION.md` (a change `remove-dead-auth-example` ainda
  vai acrescentar uma seção a ele; só o link de memória quebrado é corrigido aqui, e ele fica fora do limite de 250
  linhas até essa change ser arquivada), `FRONTEND_UI.md` (novo, vem da `refine-frontend-layout-a11y`, 162 linhas),
  mudar política de branches ou de CI, e escrever `AUTH.md` ou `TROUBLESHOOTING.md`.

Pré-requisito de ambiente: o dono tem alterações locais não commitadas em `DEPLOY.md`, `DEVELOPMENT.md`, `DOCKER.md`,
`ENVIRONMENT_VARIABLES.md`, `PRODUCTION_SETUP.md`, `README.md` e `WORKFLOW.md`, e `FRONTEND_UI.md` ainda é arquivo novo da
árvore dele. O executor parte de uma branch limpa e deve esperar conflitos de merge nesses sete arquivos, em especial
`DEPLOY.md`, `PRODUCTION_SETUP.md`, `DOCKER.md` e `README.md`, que esta change edita; registrar os conflitos e a
resolução na descrição do PR. `CODE_STANDARDS.md`, `GIT_FLOW.md`, `PERFORMANCE.md`, `TESTING.md`, `REDIS_MODELING.md`,
`SECURITY_ISSUES.md` e `TELEGRAM_DISCORD_SETUP.md` não têm alteração local.

Base da branch: não é `main`. Local e remoto, `main` está 37 commits atrás de `chore/organize-monorepo` e **não tem a
pasta `docs/`**, nem `openspec/` nem `.claude/`; a branch limpa deve sair de `origin/chore/organize-monorepo`
(commit `0202405`). As specs desta change estão em arquivos ainda não commitados da árvore do dono; ele precisa
commitá-las na branch base antes de o executor começar. Se `remove-dead-auth-example` e `fix-dev-environment` (14/18)
forem integradas antes, rebasear nelas. `align-branching-with-main` reescreve `GIT_FLOW.md` e retoca `WORKFLOW.md` e
`CODE_STANDARDS.md` (a política de branches é dela, não desta change); integrar essa primeiro e aparar depois, ou
deixar `GIT_FLOW.md` por último (ver `design.md`).

## Capabilities

### New Capabilities
- `docs-reference-budget`: limite de tamanho, fonte única por tema, fidelidade ao repositório, nome do produto e links
  válidos para os documentos de referência em `docs/`.

### Modified Capabilities
(nenhuma)

## Impact

- Editados: `docs/TESTING.md`, `CODE_STANDARDS.md`, `PERFORMANCE.md`, `DEPLOY.md`, `GIT_FLOW.md`, `PRODUCTION_SETUP.md`,
  `REDIS_MODELING.md`, `SECURITY_ISSUES.md`, `DOCKER.md`, `TELEGRAM_DISCORD_SETUP.md`, `WORKFLOW.md` (só links),
  `IP_SECURITY_IMPLEMENTATION.md` (só o link quebrado) e `README.md`.
- Nenhum código, workflow ou configuração muda. `.claude/agents/devops.md` cita `PRODUCTION_SETUP.md`: o arquivo
  continua existindo, então a referência segue válida.
- Sem mudança de rota, API, banco ou variável de ambiente.
