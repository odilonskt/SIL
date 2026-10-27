# Tasks

Executor: `backend` nos grupos 1, 2, 5 e 6; `frontend` no grupo 3; `devops` no grupo 4. Rodar yarn no Windows (ver
`docs/DEVELOPMENT.md`; do WSL, `cmd.exe /c "cd /d C:\Users\User\Desktop\projeto-feedback-prod && yarn <script>"`). Nunca
`npx eslint`; `yarn lint` do backend reescreve arquivos, use `lint:check`. Base: branch limpa a partir de
`origin/chore/organize-monorepo` (ver o proposal), não de `main`; esperar conflitos em `package.json`, `yarn.lock` e
`docs/README.md`. As respostas às perguntas abertas de `design.md` (superfície pública, ferramenta) vêm do dono antes do
grupo 2.

## 1. Medir antes de impor

- [ ] 1.1 Confirmar o que o Nx impõe hoje. Em uma árvore descartável, adicionar a `packages/backend/src/modules/products/products.service.ts` um import de `../../../../frontend/src/lib/api` e outro de `../automation/publishers/publisher-registry.service`, e rodar o lint do backend; reverter com `git checkout`. Verificar com `yarn --cwd packages/backend lint:check` mostrando erro só para o primeiro (backend importando frontend) e nada para o segundo, e anotar o resultado em `design.md`
- [ ] 1.2 Instalar `dependency-cruiser` (versão com pelo menos duas semanas de publicação) como devDependency da raiz, criar `.dependency-cruiser.cjs` só com o `tsConfig` e um relatório sem regras e confirmar que resolve o alias `@/*` do frontend e os imports relativos do backend. Verificar com `yarn depcruise packages/frontend/src packages/backend/src --output-type err` terminando sem erro de resolução e `yarn depcruise packages/frontend/src --output-type json` listando dependências de `src/app/products/page.tsx` para `src/components/products/products-list.tsx`
- [ ] 1.3 Reproduzir a medição do proposal com a ferramenta. Verificar com os números: 118 imports entre módulos em código de produção, 26 pela porta pública, 92 profundos, 4 depois da superfície publicada; 0 de `shared` para módulos, de `config` para módulos, de `components`/`lib` para `app` e de `ui`/`magicui` para outras pastas de componentes. Se algum número divergir, corrigir o proposal antes de seguir

## 2. Regras do backend (testes primeiro)

- [ ] 2.1 Criar `tools/boundaries-fixture/` com a mesma árvore relativa (`packages/backend/src/modules/{a,b,shared}`, `packages/backend/src/config`, `packages/frontend/src/{app,components/ui,components/auth,lib}`) e uma violação plantada de cada tipo da spec (import profundo, `shared` virado para dentro, `config` dependendo de módulo, ciclo, componente importando de `app/`, primitivo importando de componente) mais os casos permitidos; criar o script raiz `check:boundaries:selftest` que roda a configuração sobre a fixture e compara com a lista esperada de violações. Verificar com `yarn check:boundaries:selftest` falhando (regras ainda não existem) com a lista esperada exibida
- [ ] 2.2 Escrever as regras do backend em `.dependency-cruiser.cjs`: import profundo entre módulos com grupo de captura do módulo de origem e superfície publicada (`<m>.module.ts`, `*.service.ts` na raiz, `auth/{decorators,guards,interfaces}`, `api-keys/{guards,interceptors,utils}`), excluindo `*.spec.ts`, em **aviso**; `shared` sem módulos de negócio, `config` sem módulos e ausência de ciclos entre módulos em **erro**. Verificar com `yarn check:boundaries:selftest` passando para os casos de backend e `yarn check:boundaries` reportando 4 avisos e 0 erros no código real

## 3. Regras do frontend

- [ ] 3.1 Escrever as regras do frontend em `.dependency-cruiser.cjs`, em **erro**: `components/` e `lib/` sem importar de `app/`; `components/ui` e `components/magicui` sem importar de outras pastas de componentes (exceto entre si). Verificar com `yarn check:boundaries:selftest` passando para os casos de frontend e `yarn check:boundaries` com 0 erros no código real
- [ ] 3.2 Alinhar com `clarify-design-system-boundary`: se ela já foi integrada, a regra de `ui`/`magicui` apenas a cobra; se não, registrar no PR que a fronteira será documentada por ela. Verificar com `grep -n "magicui" packages/frontend/CLAUDE.md` e a regra de `ui`/`magicui` passando

## 4. Scripts e CI

- [ ] 4.1 Adicionar à raiz os scripts `check:boundaries` (a verificação real) e `check:boundaries:selftest`. Verificar com `yarn check:boundaries` terminando com saída 0 enquanto só há avisos
- [ ] 4.2 Adicionar um passo de CI próprio, que roda o autoteste e `yarn check:boundaries` sem `|| true`, em um workflow existente (`backend.yml` ou `continuous-tests.yml`). Verificar com `grep -n "check:boundaries" .github/workflows/*.yml` e, em um PR de teste com um import profundo plantado em um `*.service.ts`, o passo exibindo o aviso sem falhar (e falhando quando o import plantado fere uma regra de erro)

## 5. Resolver as 4 violações e virar erro

- [ ] 5.1 Para cada violação, antes de mexer, confirmar que há spec que cobre o service afetado (`campaigns.service`, `affiliate-links.service`); se não houver, escrever o teste mínimo do comportamento tocado. Verificar com `yarn --cwd packages/backend test --testPathPattern="campaigns.service|affiliate-links.service"` passando contra o código atual
- [ ] 5.2 Resolver `affiliate-links.service` → `marketplace/marketplace-provider.registry` e `campaigns.service` → `content/utils/render-template` conforme `design.md` (exportar pelo módulo/service ou mover para `shared/`). Verificar com `yarn check:boundaries` mostrando 2 avisos a menos e `yarn --cwd packages/backend test` passando
- [ ] 5.3 Resolver `campaigns.service` → `automation/publishers/publisher-registry.service` e → `automation/sales-post-transitions` conforme `design.md` e a resposta à pergunta 2. Verificar com `yarn check:boundaries` com 0 avisos e `yarn --cwd packages/backend test` passando
- [ ] 5.4 Virar a regra de import profundo para **erro**. Verificar com `yarn check:boundaries` com saída 0 no código atual e, ao plantar um import profundo novo em um `*.service.ts` (e reverter), saída diferente de zero
- [ ] 5.5 Rodar tudo do backend e do frontend. Verificar com `yarn --cwd packages/backend type-check && yarn --cwd packages/backend test && yarn --cwd packages/backend build && yarn --cwd packages/frontend type-check && yarn --cwd packages/frontend test` com saída 0

## 6. Mapa de módulos

- [ ] 6.1 Atualizar o grafo e consultar. Verificar com `graphify update .` e `grep "Built from commit" graphify-out/GRAPH_REPORT.md` mostrando o commit atual (`git rev-parse --short HEAD`)
- [ ] 6.2 Gerar a lista de dependências entre módulos pela ferramenta (`yarn depcruise packages/backend/src --output-type json` reduzido a pares módulo → módulo) e coletar a responsabilidade de cada módulo com `graphify explain "<Módulo>Module"` e `packages/backend/CLAUDE.md`. Verificar com a lista de 22 diretórios de `packages/backend/src/modules/` (`ls packages/backend/src/modules`) cobertos, sem sobrar nem faltar
- [ ] 6.3 Escrever `docs/ARCHITECTURE.md` (até 250 linhas): uma linha por módulo (responsabilidade e "depende de"), a linha de `config/`, a nota de que a camada transversal é `src/modules/shared/` (`src/shared/` vazio no disco não conta) e a seção curta do frontend com a regra de fronteira. Verificar com `wc -l docs/ARCHITECTURE.md` ≤ 250 e a comparação linha a linha de "depende de" com a saída da 6.2 sem diferença
- [ ] 6.4 Acrescentar a linha de `ARCHITECTURE.md` em `docs/README.md` e o ponteiro (mapa e `yarn check:boundaries`) em `packages/backend/CLAUDE.md`. Verificar com `grep -c "ARCHITECTURE.md" docs/README.md` igual a 1 e `grep -n "ARCHITECTURE.md\|check:boundaries" packages/backend/CLAUDE.md` com as duas menções

## 7. Registro de conflitos

- [ ] 7.1 Rebasear na base mais recente e listar no PR os arquivos conflitantes com as alterações locais do dono (`package.json`, `yarn.lock`, `docs/README.md`) e a resolução. Verificar com `yarn install --frozen-lockfile` passando depois da resolução e `git diff --name-status origin/chore/organize-monorepo...HEAD` sem arquivos fora do escopo do proposal

## Workflow follow-up

- `qa` planta um import profundo e um de `components` para `app` em branches descartáveis e confirma que o CI reprova; confere que o backend sobe e responde `/api/v1/status` como antes.
- Análise do `devops`: confirmar o tempo do passo novo de CI, que o `yarn install --frozen-lockfile` continua passando e que a imagem Docker do backend não passou a depender da nova ferramenta. Depois da revisão, arquivar a change; considerar uma change futura para a opção B (mover decoradores e guards de `auth` para `shared/`) e para aplicar as regras às specs.
