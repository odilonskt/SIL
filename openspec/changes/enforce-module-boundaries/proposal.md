# Proposal

## Why

`@nx/enforce-module-boundaries` já está configurado em `packages/backend/.eslintrc.js` (linha 33) e em
`packages/frontend/eslint.config.mjs` (linha 260), mas pela leitura da configuração ele só impõe uma coisa: um
projeto com a tag `scope:backend` só depende de projetos `scope:backend`, e `scope:frontend` só de `scope:frontend`
(`depConstraints` com essas duas entradas, `allow: []`; as tags vêm de `nx.tags` nos `package.json` dos dois pacotes).
Ele enxerga **projetos Nx**, não pastas: nada impede um módulo do backend de importar o interior de outro, nem
`components/` de importar de `app/`. (A tarefa 1.1 confirma isso na prática, injetando um import proibido.) Além disso,
nenhuma checagem de lint bloqueia hoje: `backend.yml` e `frontend.yml` rodam `yarn lint || true`, e o `yarn lint` do
backend roda com `--fix`.

Medição em 2026-10-27 sobre `packages/backend/src` (266 arquivos `.ts`, 792 imports relativos, sem aliases de path) e
`packages/frontend/src`, com um script de análise dos imports:

| Verificação | Resultado |
|---|---|
| Imports entre módulos de `src/modules/*` (sem contar `shared`) | 148 (118 em código de produção, 30 em `*.spec.ts`) |
| Dos 118, pela porta pública (`<m>/<m>.module.ts` ou `<m>/*.service.ts` na raiz do módulo) | 26 |
| Dos 118, imports profundos | **92**: `auth/decorators` 44, `auth/interfaces` 23, `auth/guards` 10, `api-keys/guards` 6, `api-keys/interceptors` 3, `api-keys/utils` 2, e 4 isolados (ver abaixo) |
| Imports profundos que não são decoradores, guards, interfaces ou utilitários de `auth`/`api-keys` | **4**: `affiliate-links.service` → `marketplace/marketplace-provider.registry`; `campaigns.service` → `content/utils/render-template`, → `automation/publishers/publisher-registry.service` e → `automation/sales-post-transitions` |
| `modules/shared` importando módulos de negócio | 0 |
| `config/` importando módulos (`config/env.schema.ts` não tem imports relativos) | 0 |
| Ciclos entre módulos (olhando as arestas acima) | 0 (os 20 módulos de negócio dependem de `auth`, que não depende de nenhum; `forwardRef` não aparece fora de testes) |
| Frontend: `components/` importando de `app/` (`@/app/...` ou `../app/...`) | 0 |
| Frontend: `lib/` importando de `components/` ou `app/` | 0 |
| Frontend: `components/ui` e `components/magicui` importando outras pastas de componentes | 0 |

Ou seja: o problema real do backend não é uma bagunça de imports, e sim a falta de uma **definição de superfície pública**.
Os decoradores, guards e interfaces de `auth` e `api-keys` são, na prática, a API transversal que todos usam (a Nest
os espalha assim); contá-los como violação dá 92 avisos que ninguém vai corrigir, e escondem os 4 que importam. No
frontend as regras já valem hoje e só precisam de uma trava.

Fatos que corrigem o pedido: a camada transversal é `src/modules/shared/` (`crypto`, `mail`, `plan-access`, `prisma`);
`src/shared/` existe no disco como pasta vazia (não está no Git). O `config/` tem um único arquivo.

## What Changes

- Uma ferramenta de verificação de dependências por pasta, separada do `eslint` (decisão e alternativas em
  `design.md`), com as regras abaixo, para backend e frontend:
  - Backend: um módulo só importa outro módulo pela **superfície pública**: `<m>/<m>.module.ts`, `<m>/*.service.ts` na
    raiz do módulo e, por decisão a confirmar (pergunta aberta 1), `auth/{decorators,guards,interfaces}` e
    `api-keys/{guards,interceptors,utils}`. Qualquer outro caminho é violação. `modules/shared` é importável por todos e não
    importa módulos de negócio; `config/` não importa módulos; sem ciclos entre módulos. Arquivos `*.spec.ts` ficam fora
    por ora (20 dos 30 imports de spec são profundos, por causa de mocks).
  - Frontend: `components/` e `lib/` não importam de `app/`; `components/ui` e `components/magicui` não importam outras
    pastas de componentes (fronteira de `clarify-design-system-boundary`).
- Entrada em produção em duas fases: regras com 0 violações hoje (shared, config, ciclos, frontend) entram como
  **erro** já na primeira fase; a regra de import profundo do backend entra como **aviso**, as 4 violações restantes são
  resolvidas (cada uma é promovida à superfície pública ou movida para `shared/`) e só então a regra vira erro. A
  verificação roda como passo próprio do CI, que bloqueia só em erro, fora do `yarn lint || true`.
- O `@nx/enforce-module-boundaries` existente fica como está.
- Entrega adicional: `docs/ARCHITECTURE.md` (até 250 linhas) com o mapa de módulos: uma linha por módulo do backend, a
  quem ele serve e de quem depende, mais uma seção curta do frontend. As dependências vêm da ferramenta de verificação; as
  descrições, do `graphify` (o grafo atual foi gerado no commit `514e3f35`, não no `HEAD`: rodar `graphify update .`
  antes).
- Fora de escopo: mover decoradores/guards de `auth` para `shared/` (reorganização que cruza com a change
  `split-auth-service`, ainda sem conteúdo), transformar módulos em projetos Nx, aplicar as regras a `*.spec.ts` e a
  `packages/mcp`, e mudar `yarn lint`.

Pré-requisito de ambiente: o dono tem alterações locais não commitadas em `package.json` (raiz), `yarn.lock` e
`docs/README.md`, que esta change também edita (dependência de desenvolvimento e script na raiz; linha do
`ARCHITECTURE.md` no índice). O executor parte de uma branch limpa e deve esperar conflitos de merge nesses três arquivos
(o `yarn.lock` se resolve refazendo `yarn install` depois de integrar o `package.json`), registrando-os no PR.
`.eslintrc.js`, `eslint.config.mjs`, os workflows e `packages/backend/CLAUDE.md` não têm alteração local.

Base da branch: não é `main`. Local e remoto, `main` está 37 commits atrás de `chore/organize-monorepo` e não tem
`docs/`, `openspec/` nem o `CLAUDE.md` do backend; a branch limpa deve sair de `origin/chore/organize-monorepo`
(commit `0202405`). As specs desta change estão em arquivos ainda não commitados da árvore do dono; ele precisa
commitá-las na branch base antes de o executor começar.

Ordem com outras changes: `enforce-ci-quality-gates` torna lint e type-check portas reais nos mesmos workflows; o passo de
CI desta change é independente do lint (usa `check:boundaries`) e só precisa não colidir no arquivo de workflow. Ela
também registra que `yarn --cwd packages/backend lint:check` passa hoje, o que serve de linha de base para a tarefa 1.1.
`docs/README.md` também é editado por `trim-and-index-docs` (preferir rodar esta depois, para
só acrescentar a linha do `ARCHITECTURE.md`); `split-auth-service` e `remove-dead-auth-example` mexem em `auth/`, onde
estão 77 dos 92 imports profundos; a opção recomendada de superfície pública não depende do resultado delas.

## Capabilities

### New Capabilities
- `module-boundaries`: quais imports entre módulos do backend e entre pastas do frontend são permitidos, como são
  verificados e como a regra entra em vigor.
- `architecture-map`: o mapa curto de módulos em `docs/ARCHITECTURE.md` e como ele é mantido fiel ao código.

### Modified Capabilities
(nenhuma)

## Impact

- Novos: `.dependency-cruiser.cjs` (raiz), `tools/boundaries-fixture/` (fixture do autoteste), `docs/ARCHITECTURE.md`, passo
  de CI (`.github/workflows/`), scripts `check:boundaries` e `check:boundaries:selftest` na raiz.
- Editados: `package.json` e `yarn.lock` (devDependency), `docs/README.md`, `packages/backend/CLAUDE.md` (um ponteiro
  para a regra e para o mapa) e, para resolver as 4 violações, `campaigns.service.ts`, `affiliate-links.service.ts` e os
  módulos `marketplace`, `content` e `automation` (exports).
- Sem mudança de rota, API, banco, comportamento em produção ou variável de ambiente.
