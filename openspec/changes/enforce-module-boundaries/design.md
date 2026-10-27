# Design

## Decisão 1: com que ferramenta verificar

O `@nx/enforce-module-boundaries` só relaciona projetos Nx. Para cobrar fronteiras entre pastas, as opções são:

| Opção | Prós | Contras |
|---|---|---|
| Transformar cada módulo em projeto/lib Nx | usa a regra que já existe | reestruturação enorme (22 módulos), `package.json`/tags por módulo, fora de proporção |
| `import/no-restricted-paths` (eslint-plugin-import) | já dentro do ESLint | o backend usa ESLint 8 com `.eslintrc.js` (a raiz e o frontend usam ESLint 9), o plugin não é dependência declarada do backend, precisa de resolvedor de `.ts` e de uma zona por módulo (22) |
| `no-restricted-imports` (núcleo do ESLint) | sem dependência nova | casa com o texto do import; imports relativos (`../../auth/...`) não distinguem módulo próprio de alheio |
| **`dependency-cruiser`** (recomendada) | uma dependência de desenvolvimento; regras por expressão regular com grupo de captura (`$1` = módulo de origem), então uma regra cobre os 21 módulos; severidade `warn` ou `error` por regra; roda como passo de CI próprio, sem depender do `lint || true`; também produz a lista de dependências que alimenta o `ARCHITECTURE.md` | dependência nova (versão com pelo menos duas semanas de publicação), uma configuração a mais |

Recomendação: `dependency-cruiser`, uma configuração na raiz (`.dependency-cruiser.cjs`) para os dois pacotes, com
`tsConfig` de cada pacote para resolver o alias `@/*` do frontend (a tarefa 1.2 confirma). Não ativa o ESLint nem muda
`yarn lint`.

## Decisão 2: o que é a superfície pública de um módulo

Definição base (a do pedido): `<m>/<m>.module.ts` e `<m>/*.service.ts` na raiz do módulo. Com só ela, as violações
são 92, das quais 88 são decoradores, guards, interfaces e utilitários de `auth` e `api-keys`, que funcionam como a API
transversal do sistema: `@CurrentUser()`, `@Public()`, `@Roles()`, `RolesGuard`, `AuthenticatedUser`, `ApiKeyGuard`.

- **Opção A (recomendada)**: a superfície publicada também inclui `auth/{decorators,guards,interfaces}/**` e
  `api-keys/{guards,interceptors,utils}/**`. Restam 4 violações reais. Não mexe em `auth/`, que `split-auth-service` e
  `remove-dead-auth-example` estão alterando.
- **Opção B**: só a definição base; mover esses artefatos para `modules/shared/` (por exemplo `shared/auth/`), tocando
  88 imports. Mais limpo no fim, mas é uma reorganização grande que colide com `split-auth-service`. Pode ser uma
  change futura que apenas remove as exceções da opção A.

## Decisão 3: severidade e prazo

- Regras que hoje têm 0 violações (shared sem módulos de negócio, config sem módulos, sem ciclos entre módulos, frontend
  `components/`/`lib/` sem `app/`, `ui/`/`magicui/` sem outras pastas de componentes): **erro** desde o início. Entram sem
  custo e travam regressão.
- Regra de import profundo do backend: **aviso** na primeira fase (relatório no CI, sem bloquear). As 4 violações são
  resolvidas uma a uma e a regra vira **erro** na mesma change, assim que a contagem de avisos chegar a zero. Como a
  ferramenta só devolve código de saída diferente de zero para `error`, o CI passa a bloquear exatamente no momento da
  virada.

## Como resolver as 4 violações restantes

Cada uma vira uma pequena decisão do `backend` no PR, com teste existente passando (`yarn test`):

1. `affiliate-links.service` → `marketplace/marketplace-provider.registry`: exportar o registro pelo `MarketplaceModule` e
   importá-lo por um arquivo da superfície (ou, se o dono preferir, ampliar a superfície a `*.registry.ts` na raiz do módulo,
   o que também resolve este caso).
2. `campaigns.service` → `content/utils/render-template`: se mais de um módulo usa a função, mover para `modules/shared/`;
   se só `campaigns` usa, expor por `ContentService`.
3. `campaigns.service` → `automation/publishers/publisher-registry.service`: expor a operação necessária por
   `automation/*.service.ts` (a lógica de publicação continua em `automation`, como pede o `CLAUDE.md` do backend).
4. `campaigns.service` → `automation/sales-post-transitions`: arquivo na raiz de `automation` que não é service; exportar
   por um service de `automation` ou incluir `sales-post-transitions` na superfície (pergunta aberta 2).

## Perguntas abertas (precisam de decisão do dono)

1. Opção A ou B da decisão 2? Recomendação: A agora, B depois de `split-auth-service`.
2. A superfície pública pode incluir arquivos de raiz que não são `*.module.ts` nem `*.service.ts`, como
   `*.registry.ts` e `sales-post-transitions.ts`? Recomendação: não; resolver pelas exportações dos services.
3. `dependency-cruiser` como dependência de desenvolvimento da raiz está aprovada? Se não, a alternativa é ESLint
   `import/no-restricted-paths` no backend, com o custo descrito acima.

## Riscos

- Falso positivo por regex frouxa: a fixture de autoteste (`tools/boundaries-fixture/`) cobre os casos de permitido e
  proibido, e a contagem da primeira execução precisa bater com a medição do proposal (92 profundos, 4 após a opção A);
  se divergir, o proposal é corrigido antes de seguir.
- Imports dinâmicos (`import()`) e `jest.mock('...')` não são arestas estáticas: a ferramenta vê `import`/`require`
  estáticos, e as specs ficam fora.
- Conflito de `yarn.lock` com o do dono: resolver refazendo `yarn install` depois de integrar o `package.json`.
