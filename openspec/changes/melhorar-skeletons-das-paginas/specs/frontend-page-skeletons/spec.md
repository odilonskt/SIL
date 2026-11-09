## ADDED Requirements

### Requirement: Primitivos de esqueleto acessíveis e decorativos
`components/ui/skeleton.tsx` SHALL expor `Skeleton` (bloco decorativo com `aria-hidden="true"`, `animate-pulse` com `motion-reduce:animate-none` e `bg-muted`) e os compostos `SkeletonRegion`, `SkeletonText`, `SkeletonPageHeader`, `SkeletonStatGrid`, `SkeletonCard`, `SkeletonList` e `SkeletonTable`. `SkeletonRegion` SHALL renderizar `role="status"` com `aria-busy="true"` e exatamente um texto `sr-only` ("Carregando…" por padrão, ou o `label` recebido); os demais compostos SHALL ser puramente decorativos, sem `role`, sem texto e sem cores literais.

#### Scenario: Um único anúncio
- **WHEN** um `SkeletonRegion` contém um `SkeletonStatGrid`, um `SkeletonList` e um `SkeletonTable`
- **THEN** existe um único elemento `role="status"` com `aria-busy="true"`, um único texto acessível "Carregando…", e todos os blocos internos têm `aria-hidden="true"`

#### Scenario: Movimento reduzido e tema
- **WHEN** qualquer bloco `Skeleton` é renderizado
- **THEN** sua classe contém `motion-reduce:animate-none` e `bg-muted`, e nenhuma classe de cor literal do Tailwind (`gray-`, `slate-`, `zinc-`, `neutral-`)

#### Scenario: Sem dado fictício
- **WHEN** qualquer composto é renderizado
- **THEN** o único texto na árvore acessível é o rótulo de carregamento; não há números nem nomes

### Requirement: Esqueleto espelha o layout real da tela
Cada tela coberta SHALL ter um esqueleto de página que reproduz a mesma estrutura da tela carregada (cabeçalho com título e descrição, ações, grade de cartões de métrica, lista de cartões, tabela) com os mesmos contêineres (`max-w-*`, grades responsivas, `Card`/`CardHeader`/`CardContent`) e alturas de linha, e SHALL ser o mesmo componente usado no `loading.tsx` da rota e na ramificação de autenticação pendente da tela. Em 360 px não há rolagem horizontal (nenhuma largura fixa maior que o contêiner).

#### Scenario: Produtos
- **WHEN** `/products` carrega
- **THEN** o esqueleto tem cabeçalho de página, três cartões de métrica numa grade `sm:grid-cols-3`, a faixa de busca/filtro e uma lista de cartões de produto

#### Scenario: Links de afiliado
- **WHEN** `/affiliate-links` carrega
- **THEN** o esqueleto tem cabeçalho com botão de ação, dois cartões de métrica em `sm:grid-cols-2` e uma lista de cartões de link

#### Scenario: Dashboard
- **WHEN** `/dashboard` carrega
- **THEN** o esqueleto tem saudação, quatro cartões de métrica (`md:grid-cols-2 lg:grid-cols-4`), o gráfico com a lista de ranking em `lg:grid-cols-3` e os cartões de resumo e atividade

#### Scenario: Bots e relatórios
- **WHEN** `/bots` ou `/reports` carrega
- **THEN** o esqueleto de bots tem cabeçalho, filtros e cartões com tabela; o de relatórios tem cabeçalho, abas e o conteúdo da primeira aba

### Requirement: Rotas autenticadas principais têm loading.tsx
`dashboard`, `products`, `affiliate-links`, `automations`, `reports`, `notifications`, `profile`, `settings`, `settings/billing`, `settings/credentials` e `bots` SHALL ter `loading.tsx` que renderiza o `DashboardShell` (mesmo título da tela) com o esqueleto da própria tela, de modo que a navegação não mostre tela em branco nem o esqueleto genérico da raiz.

#### Scenario: Navegação para uma rota coberta
- **WHEN** o `loading.tsx` da rota é renderizado
- **THEN** aparece o shell com o título da tela, o esqueleto da tela dentro de um `role="status"` com `aria-busy="true"`, e nenhum texto de conteúdo real

### Requirement: Telas de cliente trocam bloco genérico por esqueleto equivalente
Enquanto `useAuth()` carrega, as telas listadas no `proposal.md` SHALL renderizar o esqueleto da página (e não um bloco `h-64`); enquanto a API da lista está pendente, SHALL renderizar `SkeletonList`/`SkeletonCard`/`SkeletonTable` equivalentes ao item real, sem `div` com `animate-pulse` escrito à mão. Quando a API resolve, o esqueleto SHALL sumir e o conteúdo real aparecer. Onde a tela já tem `LiveRegion` com o texto de carregando, o esqueleto da lista SHALL ser decorativo (sem segundo `role="status"`).

#### Scenario: API pendente
- **WHEN** a lista de notificações é montada com a API ainda pendente
- **THEN** existe o esqueleto da lista (blocos `aria-hidden`) e nenhum item real

#### Scenario: API resolve
- **WHEN** a API responde
- **THEN** o esqueleto desaparece e os itens reais são exibidos

#### Scenario: Autenticação pendente
- **WHEN** `useAuth()` retorna `isLoading: true` em products, affiliate-links, automations, reports, bots, notifications, profile, billing, credentials ou change-password
- **THEN** a tela mostra um único `role="status"` com `aria-busy="true"` com o esqueleto da própria tela, e nada do conteúdo real
