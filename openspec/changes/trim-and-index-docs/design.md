# Design

## Regra de corte

Para cada trecho que sai de um doc, vale uma de três razões, e o PR as registra por doc:

1. **Duplicado**: o mesmo conteúdo já está no doc dono do tema (link no lugar).
2. **Derivável**: está em arquivo de configuração ou `package.json` (link para o arquivo, sem copiar valores).
3. **Falso ou sem uso**: descreve ferramenta, arquivo ou comportamento que o repositório não tem.

Informação única (passo de deploy, limite, decisão) não sai. O histórico fica no Git; `docs/archive/` não recebe nada.

## Decisões por doc

| Doc | Dono do tema | Fica | Sai |
|---|---|---|---|
| `TESTING.md` | testes | convenções (specs ao lado do código, AAA, mocks, factories), como rodar (`test`, `test:cov`, `test:e2e`), metas de cobertura, CI | Vitest, Cypress/Playwright, exemplos longos de código |
| `CODE_STANDARDS.md` | padrão de código | convenções que nenhuma ferramenta impõe (imports, nomes, comentários, tipos, React, NestJS), checklist | cópia de config de ESLint/Prettier (vira link para `.eslintrc.js`, `eslint.config.mjs`, `.prettierrc.json`), regras de branch/commit (vão para `GIT_FLOW.md`), afirmações falsas sobre Husky e `any` |
| `PERFORMANCE.md` | performance | queries, índices, paginação, code splitting, imagens, medição | instalação de Sentry, cache Redis (link para `REDIS_MODELING.md`) |
| `DEPLOY.md` | procedimento de deploy | pré-requisitos, `scripts/prod.sh` e Compose de produção, migrations com `prisma migrate deploy`, verificação, rollback, VPS essencial, nota de que o frontend não tem deploy automático (já existe) | fluxo de PR/branch (link para `GIT_FLOW.md`/`WORKFLOW.md`), "Deploy Local" (está em `DEVELOPMENT.md`), `yarn@4.0.0`, link para `TROUBLESHOOTING.md`, o que for igual a `PRODUCTION_SETUP.md` |
| `PRODUCTION_SETUP.md` | configuração de produção | variáveis de produção, arquitetura, checklist pré-deploy | "o que foi criado", comandos repetidos do `DEPLOY.md`, bloco "Start Now" |
| `GIT_FLOW.md` | branches, commits e PR | modelo de branches, comandos de feature/release/hotfix, convenção de commit | repetições de "equivalente a", instalação detalhada do git-flow por sistema |
| `REDIS_MODELING.md` | chaves e dados Redis | convenção de chaves e usos reais (`ThrottlerStorageRedisService`, BullMQ) | seções "Future" e exemplos de chaves que o backend não cria (conferir por `grep` em `packages/backend/src`) |
| `SECURITY_ISSUES.md` | achados | achados abertos | domínio `feedbackpro.local` (vira `example.com`) e 5 linhas de enfeite |

`PRODUCTION_SETUP.md` **não** é fundido em `DEPLOY.md`: `.claude/agents/devops.md` o cita, e dois documentos curtos com
papéis distintos (procedimento e referência de configuração) cabem no limite sem quebrar essa referência.

## Nome do produto (pergunta aberta)

O texto passa a dizer "plataforma de automação de afiliados" (ou "a plataforma"), igual ao `README.md`. Se o dono quiser
um nome comercial, ele ainda não existe no repositório: a interface mostra "FeedBack Pro" (cabeçalhos) e as changes
`update-branding-favicon` e `redesign-site-shadcn-style` mexem em marca e logo. Até isso ser decidido, os docs não
usam nome de marca. No guia do Telegram/Discord, o nome sugerido para o bot passa a ser um exemplo ("Meu Bot de
Afiliados") em vez de "Feedback Pro".

## Coordenação com `align-branching-with-main`

`GIT_FLOW.md`, `WORKFLOW.md`, `backend.yml` e `backend-deploy.yml` assumem uma branch `develop`, mas
`git ls-remote --heads origin` não lista `develop` (só `main` e branches de trabalho). Essa divergência é tratada pela
change `align-branching-with-main`, que reescreve `GIT_FLOW.md` como fluxo de tronco único e ajusta `WORKFLOW.md` e
`CODE_STANDARDS.md`. Esta change **não decide política de branches**: se `align-branching-with-main` já foi integrada, o
`GIT_FLOW.md` dela é o ponto de partida e aqui só se confere o limite de 250 linhas e a fonte única; se ainda não foi,
a tarefa 3.4 (e o trecho de commits de `CODE_STANDARDS.md`) espera por ela em vez de aparar um texto que vai ser
reescrito.

## Como medir

- Tamanho: `wc -l` por arquivo.
- Duplicação: `grep -l` por marcadores únicos de cada tema (por exemplo `prod.sh`, `Conventional Commits`,
  `jest.config`) devolve só o doc dono.
- Links: laço de shell que extrai `](alvo)` de cada `docs/*.md` e testa `[ -e ]` relativo ao arquivo (o mesmo usado
  para levantar os dois links quebrados de hoje).
- Nome: `grep -rniE "feedback ?pro|feedbackpro" docs --exclude-dir=archive`.
