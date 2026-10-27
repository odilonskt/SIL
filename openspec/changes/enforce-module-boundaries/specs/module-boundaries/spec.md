## ADDED Requirements

### Requirement: Um módulo do backend só importa outro módulo pela superfície pública
Código de produção em `packages/backend/src/modules/<a>/` SHALL importar de outro módulo `<b>` (exceto `shared`) somente
a superfície pública de `<b>`: `<b>/<b>.module.ts`, `<b>/*.service.ts` na raiz do módulo e as pastas publicadas
`auth/{decorators,guards,interfaces}` e `api-keys/{guards,interceptors,utils}`. Qualquer outro caminho de `<b>` SHALL ser
reportado como violação. Arquivos `*.spec.ts` ficam fora da regra.

#### Scenario: Import pela porta pública
- **WHEN** `products/products.service.ts` importa `../auth/auth.service` ou `../auth/decorators/current-user.decorator`
- **THEN** a verificação não reporta nada

#### Scenario: Import profundo
- **WHEN** `campaigns/campaigns.service.ts` importa `../automation/publishers/publisher-registry.service`
- **THEN** a verificação reporta a violação com o módulo de origem (`campaigns`), o de destino (`automation`) e o caminho

#### Scenario: Import dentro do próprio módulo
- **WHEN** `automation/publishers/x.publisher.ts` importa `../social-publisher.interface`
- **THEN** a verificação não reporta nada

#### Scenario: Spec com mock profundo
- **WHEN** um `*.spec.ts` importa arquivos internos de outro módulo
- **THEN** a verificação não reporta nada

### Requirement: `shared` e `config` não dependem de módulos de negócio
`packages/backend/src/modules/shared/**` SHALL NOT importar de nenhum outro módulo de `src/modules`, e
`packages/backend/src/config/**` SHALL NOT importar de `src/modules`. Todo módulo SHALL poder importar `modules/shared`
em qualquer profundidade.

#### Scenario: Camada transversal virada para dentro
- **WHEN** um arquivo de `modules/shared/prisma/` importa `../../products/products.service`
- **THEN** a verificação reporta erro

#### Scenario: Configuração dependendo de módulo
- **WHEN** `config/env.schema.ts` importa um arquivo de `src/modules`
- **THEN** a verificação reporta erro

#### Scenario: Uso da camada transversal
- **WHEN** `products/products.service.ts` importa `../shared/prisma/prisma.service`
- **THEN** a verificação não reporta nada

### Requirement: Não há ciclos entre módulos do backend
O grafo de dependências entre módulos de `src/modules` SHALL ser acíclico.

#### Scenario: Ciclo introduzido
- **WHEN** `auth` passa a importar a superfície de `products`, que já importa a de `auth`
- **THEN** a verificação reporta erro de ciclo entre `auth` e `products`

### Requirement: No frontend, componentes e libs não dependem de `app/`, e primitivos não dependem de componentes
No frontend, arquivos de `src/components/` e `src/lib/` SHALL NOT importar de `src/app/`. Arquivos de
`src/components/ui/` e `src/components/magicui/` SHALL NOT importar de outras pastas de `src/components/`, exceto de
`ui/` e `magicui/` entre si.

#### Scenario: Componente importando de rota
- **WHEN** um arquivo de `components/products/` importa `@/app/products/page`
- **THEN** a verificação reporta erro

#### Scenario: Primitivo importando componente de domínio
- **WHEN** um arquivo de `components/ui/` importa `@/components/auth/auth-provider`
- **THEN** a verificação reporta erro

#### Scenario: Página compondo componentes
- **WHEN** `app/products/page.tsx` importa `@/components/products/products-list`
- **THEN** a verificação não reporta nada

### Requirement: A regra entra em vigor em duas fases e o CI a cobra
Regras com zero violações na medição inicial SHALL entrar como erro. A regra de import profundo do backend SHALL entrar como
aviso e SHALL virar erro quando a contagem de avisos chegar a zero, na mesma change. A verificação SHALL rodar como passo de
CI próprio, que falha quando há erro e que não depende de `yarn lint || true`. Uma fixture mínima SHALL provar cada regra.

#### Scenario: Medição bate com o proposal
- **WHEN** a verificação roda pela primeira vez com a regra de import profundo em aviso e a superfície publicada configurada
- **THEN** reporta 4 avisos de import profundo em código de produção (todos em `campaigns.service.ts` e `affiliate-links.service.ts`) e 0 erros; com a superfície publicada desligada reportaria 92

#### Scenario: Virada para erro
- **WHEN** as 4 violações restantes foram resolvidas e a regra de import profundo passa a erro
- **THEN** a verificação termina com código de saída 0 no código atual, e termina com código diferente de zero se um
  import profundo novo for adicionado

#### Scenario: Autoteste da fixture
- **WHEN** se executa o autoteste sobre `tools/boundaries-fixture/`
- **THEN** a verificação reporta exatamente as violações plantadas na fixture (um import profundo, um `shared` virado para
  dentro, um `config` dependendo de módulo, um ciclo, um componente importando de `app/` e um primitivo importando de
  componente de domínio) e nenhuma outra

#### Scenario: Regra do Nx preservada
- **WHEN** se abrem `packages/backend/.eslintrc.js` e `packages/frontend/eslint.config.mjs`
- **THEN** a configuração de `@nx/enforce-module-boundaries` continua como estava
