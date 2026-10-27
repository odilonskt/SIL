# Tasks

Executor de todos os grupos: `devops` (escopo: só `docs/`). Base: branch limpa a partir de
`origin/chore/organize-monorepo` (ver o proposal), **não** de `main`, que não tem `docs/`. Esperar conflitos de merge em
`DEPLOY.md`, `PRODUCTION_SETUP.md`, `DOCKER.md`, `README.md`, `WORKFLOW.md`, `DEVELOPMENT.md` e
`ENVIRONMENT_VARIABLES.md` (alterações locais não commitadas do dono). Não editar `docs/archive/`. Um commit por doc,
com a razão de cada corte (duplicado, derivável, falso ou sem uso) na mensagem. Os comandos de verificação abaixo rodam
na raiz do repositório.

## 1. Linha de base

- [ ] 1.1 Criar a branch limpa e registrar a linha de base (tamanhos, nome antigo, links). Verificar com `wc -l docs/*.md`, `grep -rniE "feedback ?pro|feedbackpro" docs --include=*.md --exclude-dir=archive -c` e o laço de links: `for f in docs/*.md README.md SECURITY.md .github/BRANCH_PROTECTION.md; do d=$(dirname $f); grep -oE "\]\(([^)#]+)(#[^)]*)?\)" $f | sed -E 's/^\]\(([^)#]+).*/\1/' | grep -vE "^(https?:|mailto:)" | sort -u | while read l; do [ -e "$d/$l" ] || echo "QUEBRADO $f -> $l"; done; done` (devolve exatamente `DEPLOY.md -> TROUBLESHOOTING.md` e `IP_SECURITY_IMPLEMENTATION.md -> ./memory/ip-logging-pattern.md`)

## 2. Correções pequenas e seguras primeiro

- [ ] 2.1 Corrigir os dois links quebrados: remover o item "Consulte TROUBLESHOOTING.md" de `DEPLOY.md` e trocar o link de memória em `IP_SECURITY_IMPLEMENTATION.md` por um resumo de uma frase (o padrão de log de IP descrito no próprio doc). Verificar com o laço de links da 1.1 sem nenhuma linha `QUEBRADO`
- [ ] 2.2 Trocar "Feedback Pro" e `feedbackpro` em `DOCKER.md`, `REDIS_MODELING.md`, `SECURITY_ISSUES.md` e `TELEGRAM_DISCORD_SETUP.md` por "a plataforma" ou nome neutro, `api.feedbackpro.local` por `api.example.com`, remover o link `docs.feedbackpro.local` e trocar o nome sugerido do bot por um exemplo. Verificar com `grep -rniE "feedback ?pro|feedbackpro" docs --include=*.md --exclude-dir=archive` sem saída (os nomes `projeto-feedback-prod` não casam)

## 3. Guias longos, um por vez (escrever o conteúdo mantido antes de apagar o resto)

- [ ] 3.1 `TESTING.md`: reescrever conforme `design.md` (Jest no backend e no frontend, `test:e2e` do backend, sem Vitest/Cypress/Playwright). Antes de escrever, conferir os scripts reais em `packages/backend/package.json` e `packages/frontend/package.json`. Verificar com `wc -l docs/TESTING.md` ≤ 250, `grep -niE "vitest|cypress" docs/TESTING.md` sem saída e cada `yarn <script>` citado presente nos `package.json`
- [ ] 3.2 `CODE_STANDARDS.md`: manter só convenções não impostas por ferramenta, trocar a cópia de ESLint/Prettier por links para `packages/backend/.eslintrc.js`, `packages/frontend/eslint.config.mjs` e `.prettierrc.json`, mover a convenção de commit para `GIT_FLOW.md` e descrever os hooks como são (`.husky/` e `commitlint.config.js` existem; `husky` não é dependência e não está instalado). Verificar com `wc -l` ≤ 250, `grep -n "eslintrc.json" docs/CODE_STANDARDS.md` sem saída e `grep -n "já vem configurado" docs/CODE_STANDARDS.md` sem saída
- [ ] 3.3 `PERFORMANCE.md`: remover Sentry e o cache Redis duplicado (link para `REDIS_MODELING.md`). Verificar com `wc -l` ≤ 250 e `grep -niE "sentry" docs/PERFORMANCE.md` sem saída
- [ ] 3.4 `GIT_FLOW.md` (depois de `align-branching-with-main` integrada; sem mudar política de branches): ficar como dono de branch, commit e PR; `WORKFLOW.md` e `CODE_STANDARDS.md` passam a linkar. Verificar com `wc -l docs/GIT_FLOW.md` ≤ 250 e `grep -n "Conventional Commits" docs/CODE_STANDARDS.md docs/WORKFLOW.md` mostrando só linhas com link para `GIT_FLOW.md`
- [ ] 3.5 `DEPLOY.md`: reduzir ao procedimento de produção, sem fluxo de PR, sem "Deploy Local", sem `yarn@4.0.0` e sem o que `PRODUCTION_SETUP.md` já diz, mantendo a nota de que o frontend não tem deploy automático e que a validação nunca zera o banco (`prisma migrate deploy`). Verificar com `wc -l docs/DEPLOY.md` ≤ 250, `grep -n "yarn@4" docs/DEPLOY.md` sem saída e `grep -c "prod.sh" docs/DEPLOY.md` maior que 0
- [ ] 3.6 `PRODUCTION_SETUP.md`: reduzir a variáveis de produção, arquitetura e checklist, com link para `DEPLOY.md` no lugar dos comandos. Verificar com `wc -l docs/PRODUCTION_SETUP.md` ≤ 250 e `grep -n "prod.sh" docs/PRODUCTION_SETUP.md` sem saída
- [ ] 3.7 `REDIS_MODELING.md` e `SECURITY_ISSUES.md`: cortar o "Future" e o que o backend não usa (conferir com `grep -rn "<prefixo de chave>" packages/backend/src` antes de apagar cada exemplo) e as 5 linhas excedentes. Verificar com `wc -l docs/REDIS_MODELING.md docs/SECURITY_ISSUES.md` ≤ 250 cada

## 4. Índice e fechamento

- [ ] 4.1 Atualizar `docs/README.md`: remover a nota de nome antigo e de links quebrados, adicionar a linha de `../.github/BRANCH_PROTECTION.md` (seção de arquitetura/fluxo), manter uma linha por doc e ajustar a descrição dos docs aparados. Verificar com `for f in docs/*.md; do b=$(basename $f); [ "$b" = README.md ] || grep -q "$b" docs/README.md || echo "FALTA $f"; done` sem saída e `grep -n "BRANCH_PROTECTION" docs/README.md` com uma linha
- [ ] 4.2 Atualizar os links de `WORKFLOW.md` que apontavam para trechos removidos. Verificar com o laço de links da 1.1 sem `QUEBRADO`
- [ ] 4.3 Rodar a verificação final. Verificar com `wc -l docs/*.md` (todos ≤ 250, exceto `IP_SECURITY_IMPLEMENTATION.md`), `git diff --stat origin/chore/organize-monorepo...HEAD -- docs/archive` vazio, o grep do nome antigo sem saída e o laço de links sem `QUEBRADO`
- [ ] 4.4 Listar na descrição do PR os arquivos que conflitaram com as alterações locais do dono e a resolução, e, por doc, as linhas cortadas por razão. Verificar com a seção preenchida (ou "sem conflitos") na descrição do PR

## Workflow follow-up

- `qa` (revisão de conteúdo): abre três docs aparados e confere que os comandos citados rodam como escritos (por exemplo `yarn --cwd packages/backend test:e2e` e `scripts/prod.sh`, sem executar deploy de verdade).
- Análise do `devops`: confirmar que nenhum workflow, `Makefile` ou agente em `.claude/agents/` cita seção removida (`grep -rn "docs/" .github .claude Makefile`). Depois da revisão, arquivar a change.
- Quando `remove-dead-auth-example` for arquivada, aparar `IP_SECURITY_IMPLEMENTATION.md` para 250 linhas em uma change própria.
