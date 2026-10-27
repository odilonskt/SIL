## ADDED Requirements

### Requirement: Nomes reservados de rota do Next.js só existem em `src/app`
Nenhum arquivo chamado `page.tsx`, `layout.tsx` ou `route.ts` SHALL existir em `packages/frontend/src` fora de
`packages/frontend/src/app`. Componentes reutilizáveis SHALL ter nome em kebab-case descrevendo o componente.

#### Scenario: Busca por nomes reservados fora de `app`
- **WHEN** se procura `page.tsx`, `layout.tsx` e `route.ts` em `packages/frontend/src` excluindo `src/app`
- **THEN** a busca não devolve nenhum arquivo

#### Scenario: Cabeçalho das áreas autenticadas
- **WHEN** se procura o componente do cabeçalho das áreas autenticadas
- **THEN** ele está em `packages/frontend/src/components/layout/app-header.tsx` e exporta `AppHeader`

### Requirement: A raiz de `components/` só contém diretórios
`packages/frontend/src/components/` SHALL conter apenas diretórios; todo componente vive na pasta do seu domínio.

#### Scenario: Arquivos soltos
- **WHEN** se listam os arquivos diretamente em `packages/frontend/src/components` (sem descer em subpastas)
- **THEN** a listagem está vazia

### Requirement: Sem componentes de cabeçalho ou avatar mortos
O frontend SHALL ter um único menu de avatar (`components/auth/avatar-dropdown.tsx`) e um único cabeçalho das áreas
autenticadas. `Avata/page.tsx`, `AuthActions.tsx` e `src/app/HeardPage.tsx`, que não eram importados, SHALL deixar de
existir.

#### Scenario: Nada referencia os removidos
- **WHEN** se procura em `packages/frontend/src` por `components/Avata`, `AuthActions`, `HeardPage` e `components/Header`
- **THEN** a busca não devolve nenhum resultado

### Requirement: O cabeçalho das áreas autenticadas preserva o comportamento ao mudar de lugar
`AppHeader` SHALL se comportar exatamente como o `Header` anterior: mesma navegação, mesma busca, mesmo contador de
notificações e mesmos botões para visitante.

#### Scenario: Navegação principal por papel
- **WHEN** `AppHeader` é renderizado com um usuário `ADMIN`, `SUPPORT` ou `ANALYST`
- **THEN** a navegação `Principal` inclui, além dos 8 destinos comuns, o link `/admin`, `/staff/support` ou
  `/staff/analytics`, respectivamente

#### Scenario: Usuário sem papel de equipe
- **WHEN** `AppHeader` é renderizado com um usuário `USER`
- **THEN** a navegação `Principal` mostra só os 8 destinos comuns (`/dashboard`, `/products`, `/affiliate-links`,
  `/automations`, `/feedback`, `/users`, `/bots`, `/reports`)

#### Scenario: Busca
- **WHEN** o usuário digita `  tênis & meia ` na busca e envia o formulário
- **THEN** o roteador recebe `/products?search=t%C3%AAnis%20%26%20meia` (valor sem espaços nas pontas e codificado)

#### Scenario: Busca vazia
- **WHEN** o usuário envia a busca só com espaços
- **THEN** nenhuma navegação ocorre

#### Scenario: Notificações
- **WHEN** o contador de não lidas devolvido por `/notifications/unread-count` é 12
- **THEN** o botão `Notificações` mostra o selo `9+`, e clicar nele navega para `/notifications`

#### Scenario: Visitante
- **WHEN** não há usuário autenticado e o carregamento terminou
- **THEN** o cabeçalho mostra os botões `Entrar` e `Cadastrar`, que levam a `/login` e `/register`

### Requirement: A mudança não quebra type-check, testes nem build do frontend
Depois da mudança, `type-check`, `test` e `build` de `packages/frontend` SHALL terminar com sucesso, e as 12 páginas que
usam o cabeçalho SHALL continuar a renderizá-lo.

#### Scenario: Verificações do pacote
- **WHEN** se executam `type-check`, `test` e `build` em `packages/frontend`
- **THEN** os três terminam com código de saída 0

#### Scenario: Importadores atualizados
- **WHEN** se procura `@/components/layout/app-header` em `packages/frontend/src/app`
- **THEN** aparecem as 12 páginas que antes importavam `@/components/Header/page`
