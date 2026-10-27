## Context

Yarn 1 (`packageManager: yarn@1.22.22`), workspaces na raiz, `yarn.lock` versionado e `--frozen-lockfile` no CI. O
`yarn.lock` da árvore de trabalho está modificado e agentes não o leem (regra do repositório): para saber a versão
resolvida use `yarn why <pacote>`, nunca abra o arquivo.

A auditoria de 2026-10-27 (ver `proposal.md`) mostra muito mais que o alerta único do Dependabot, porque a `origin/main`
não tem `yarn.lock`. Esta change precisa tratar a lista real, não só o `zod`.

## Decisions

### D1. Subir o pacote direto antes de usar `resolutions`
`resolutions` força uma versão sem que o pacote pai a tenha testado. Ordem de preferência: (1) subir a dependência
direta (`next`, `@nestjs/platform-express`); (2) se o pai ainda pede a versão vulnerável, `resolutions` pontual com
comentário no PR; (3) exceção registrada. O `package.json` raiz já usa `resolutions` (`ip-address`, `typescript`); não
estender sem necessidade.

### D2. Porta de auditoria com exceções (`scripts/audit-gate.mjs`)
`yarn audit` (v1) sai com código diferente de zero para qualquer achado no nível pedido e não tem lista de exceções.
Sem exceções, um advisory sem correção publicada deixaria o CI vermelho para sempre e alguém acabaria colocando
`|| true` (o que `enforce-ci-quality-gates` combate).
- Escolhido: script curto em Node, sem dependência, que lê `yarn audit --groups dependencies --level high --json`
  (uma linha JSON por advisory), cruza o `id` do advisory com `.github/audit-exceptions.json` e falha em achado sem
  exceção ou com `reviewBy` vencido.
- Descartado: `better-npm-audit`, `audit-ci` (dependência nova a manter e ela própria entra na auditoria).
- Descartado: migrar para Yarn Berry/pnpm só pela auditoria (fora de escopo).
- Risco: o endpoint de auditoria do registro pode falhar (exit code por falha de rede difere do código por achado). O
  script distingue as duas situações: falha de rede é falha do job com mensagem própria, não "limpo".
- `--groups dependencies`: a raiz declara `eslint`, `prettier` e `@typescript-eslint` em `dependencies` (não em
  `devDependencies`), então a cadeia do eslint aparece na auditoria de runtime. Mover para `devDependencies` é
  candidato a change própria; até lá o gate os considera, e o `brace-expansion` do eslint precisa de correção ou
  exceção como qualquer outro.

### D3. ESLint do backend: ir para 9 e flat config, em vez de ficar no 8.57
O 8.57.1 também está marcado "no longer supported". Ficar nele só adia o problema, e `@typescript-eslint ^6` não aceita
ESLint 9. A raiz e o frontend já estão em ESLint 9 / `@typescript-eslint` 8, então alinhar reduz uma árvore de
dependências duplicada (hoje `packages/backend/node_modules` guarda o próprio eslint 8).
- A configuração **efetiva** do backend é o `.eslintrc.js` (o ESLint 8 dá prioridade ao `.js` sobre o `.json`). O
  `.eslintrc.json` referencia plugins ausentes (`import`, `unused-imports`, `security`) e é configuração morta;
  migrar a partir do `.js`, não do `.json`. Não "ligar" as regras do `.json` nesta change: seria mudar a linha de base
  do lint (candidato a outra change).
- Regras a preservar do `.eslintrc.js`: `recommended` do `@typescript-eslint` e do prettier, `no-unused-vars` com
  `argsIgnorePattern`/`varsIgnorePattern` `^_` e `ignoreRestSiblings`, `no-explicit-any` desligada, regras de interface
  e retorno desligadas e `@nx/enforce-module-boundaries` com as `depConstraints` atuais. `parserOptions.project` e `env`
  (`node`, `jest`) viram `languageOptions`.
- Alternativa descartada: `ESLINT_USE_FLAT_CONFIG=false` com ESLint 9. Funciona hoje, mas o eslintrc some no ESLint 10.
- Critério: `lint:check` precisa sair limpo (linha de base de `enforce-ci-quality-gates`) e continuar reprovando as
  violações do cenário de teste. Se o `@typescript-eslint` 8 trouxer regras novas no `recommended` que acusem código
  existente, desligar a regra nova com comentário (preservar a linha de base), não corrigir centenas de linhas nesta
  change.

### D4. `shadcn-ui` e `react-query`: remover, não trocar
Nenhum arquivo do frontend importa `shadcn-ui` ou `react-query`; instalar `shadcn` como dependência só para ter a CLI
ao alcance seria dependência sem uso em runtime. A CLI é uma ferramenta de geração pontual: `npx shadcn@latest add ...`.
`@types/geoip-country` permanece (a lib não traz tipos).

### D5. CodeQL em repositório privado
Code scanning (CodeQL) em repositório privado exige GitHub Code Security habilitado na conta/organização. O agente não
consegue verificar nem ligar isso. Se o dono não o habilitar, o `audit` do D2 é a única porta e esta seção registra
a decisão. **Decisão CodeQL:** _pendente (preencher com data, conclusão do dono e alternativa na task 4.1)._

## Risks / Trade-offs

- Subir `next` (crítica) e `multer`/`body-parser` pode trazer mudança de comportamento: rodar testes, build e a checagem
  de rotas do backend; subir um pacote por commit para poder reverter.
- Gate de auditoria vermelho no primeiro PR: por isso a ordem é corrigir (grupo 3) e só então ligar a porta (grupo 5).
- Dependabot `npm` abre PRs em quantidade; `groups` e `open-pull-requests-limit` contêm o ruído.

## Migration Plan

1. Testes de caracterização (`env.schema.spec.ts`, `audit-gate.test.mjs`) antes do código.
2. `zod` (menor mudança, fecha o alerta conhecido).
3. Demais advisories altos/críticos, um pacote por commit.
4. ESLint do backend; remoção dos pacotes do frontend.
5. Job `audit`, `dependabot.yml` e CodeQL por último, com o repositório já limpo.
6. Rollback: cada commit é revertível; o gate é o último e pode ser desligado sem afetar o código.
