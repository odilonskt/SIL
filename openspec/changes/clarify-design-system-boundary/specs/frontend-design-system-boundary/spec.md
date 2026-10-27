## ADDED Requirements

### Requirement: Os tokens de design têm uma única fonte
Os tokens de design do frontend (cores, raio, espaçamento) SHALL ser definidos somente em
`packages/frontend/src/app/globals.css`. Nenhuma pasta de `packages/frontend/src` SHALL conter uma segunda definição
de tokens em TypeScript ou JSON.

#### Scenario: Pasta de tokens paralela
- **WHEN** se procura `packages/frontend/src/design-system` e arquivos `tokens.ts` ou `tokens.json` em
  `packages/frontend/src`
- **THEN** nada é encontrado

#### Scenario: Paleta antiga fora do código
- **WHEN** se procura `aaff1b` e `7fb800` em `packages/frontend/src`
- **THEN** a busca não devolve nenhum resultado

#### Scenario: Troca de uma cor do tema
- **WHEN** a cor `--primary` precisa mudar
- **THEN** a mudança é feita só em `:root` e `.dark` de `globals.css` e vale para `bg-primary` em todos os componentes

### Requirement: Cada pasta de componentes tem um papel e uma direção de dependência
`components/ui/` SHALL conter primitivos genéricos sem conhecimento de domínio, `components/magicui/` SHALL conter
componentes decorativos e animados de apresentação, e `components/<domínio>/` SHALL conter componentes de tela que
compõem os dois e usam `lib/api.ts`. `ui/` e `magicui/` SHALL NOT importar de nenhuma outra pasta de `components/`.

#### Scenario: Primitivos independentes de domínio
- **WHEN** se procuram imports de `@/components/` (exceto `@/components/ui/`) dentro de `components/ui/`
- **THEN** a busca não devolve nenhum resultado

#### Scenario: Componentes animados independentes de domínio
- **WHEN** se procuram imports de `@/components/` (exceto `@/components/magicui/` e `@/components/ui/`) dentro de
  `components/magicui/`
- **THEN** a busca não devolve nenhum resultado

#### Scenario: Regra escrita onde se lê
- **WHEN** alguém abre `packages/frontend/CLAUDE.md`
- **THEN** a seção Layout diz que `globals.css` é a fonte dos tokens e descreve o papel de `ui/`, `magicui/` e das pastas
  de domínio

### Requirement: Não há componente de exemplo sem uso
Componentes de exemplo ou de demonstração sem importador SHALL NOT existir em `packages/frontend/src`. Em particular
`example-button.tsx` e `components/magicui/animated-theme-toggler.tsx` SHALL ser removidos.

#### Scenario: Exemplos removidos
- **WHEN** se procura `ExampleButton`, `ExampleCard` e `animated-theme-toggler` em `packages/frontend/src`
- **THEN** a busca não devolve nenhum resultado

#### Scenario: Nenhuma referência quebrada
- **WHEN** se executam `type-check`, `test` e `build` em `packages/frontend`
- **THEN** os três terminam com código de saída 0
