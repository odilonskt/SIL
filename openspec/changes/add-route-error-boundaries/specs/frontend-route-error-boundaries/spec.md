## ADDED Requirements

### Requirement: Erro de rota mostra mensagem traduzida e permite tentar de novo
`app/error.tsx` SHALL ser um Client Component que mostra título e descrição traduzidos no idioma ativo (`ar`, `en`,
`es`, `ja`, `ko`, `pt`, `zh`), um botão que chama `retry` (refaz a busca no servidor e limpa o erro; `reset` só limpa o estado, ver `design.md` D5)
e links para o início e para o painel. Sem `retry` nas props, o botão SHALL chamar `reset`. A tela SHALL NOT exibir
`error.message`, `error.digest`, `error.stack` nem texto vindo do servidor.

#### Scenario: Página lança erro com mensagem do servidor
- **WHEN** `error.tsx` é renderizado com `new Error("SELECT * FROM users falhou")` e o idioma `pt`
- **THEN** o texto de `RouteError.title` de `pt.json` aparece e a string "SELECT * FROM users falhou" não aparece no DOM

#### Scenario: Usuário tenta de novo
- **WHEN** o usuário aciona o botão "tentar novamente" (clique, ou Enter/Espaço com o foco nele)
- **THEN** a função `retry` recebida é chamada exatamente uma vez e `reset` não é chamada pelo componente

#### Scenario: Reserva quando `retry` não é fornecido
- **WHEN** `error.tsx` é renderizado só com `error` e `reset` (sem `retry`) e o usuário aciona o botão
- **THEN** `reset` é chamada exatamente uma vez e nada lança

#### Scenario: Tela de erro não mostra digest
- **WHEN** `error.tsx` é renderizado com um erro cujo `digest` é `"abc123"` e cuja `message` é `"falha interna"`
- **THEN** nem "abc123" nem "falha interna" aparecem no DOM

#### Scenario: Cada idioma tem texto próprio
- **WHEN** `error.tsx` é renderizado uma vez para cada um dos 7 idiomas
- **THEN** o título exibido é igual a `RouteError.title` do JSON daquele idioma e não é uma chave crua (`RouteError.title`)

### Requirement: Erro global funciona sem o provedor de traduções
`app/global-error.tsx` SHALL ser um Client Component com `<html>` e `<body>` próprios (`lang` e `dir` do idioma
resolvido), mostrando a mesma mensagem traduzida e o botão de tentar de novo (`retry`, ou `reset` se `retry` não vier) sem `NextIntlClientProvider`, `ThemeProvider` nem `AuthProvider`. O idioma SHALL vir do cookie
`NEXT_LOCALE`, depois de `navigator.language`, depois `pt`, com texto de reserva em `pt`. SHALL NOT exibir
`error.message` nem `error.digest`.

#### Scenario: Botão de tentar de novo no erro global
- **WHEN** `global-error` é renderizado com `retry` e `reset` e o usuário aciona o botão
- **THEN** `retry` é chamada exatamente uma vez; renderizado só com `reset`, é `reset` que é chamada uma vez

#### Scenario: Cookie define o idioma
- **WHEN** `global-error` é renderizado com o cookie `NEXT_LOCALE=ar`
- **THEN** o `<html>` tem `lang="ar"` e `dir="rtl"` e o título exibido é `RouteError.title` de `ar.json`

#### Scenario: Sem cookie nem idioma suportado
- **WHEN** `global-error` é renderizado sem cookie e com `navigator.language` igual a `fr-FR`
- **THEN** o idioma usado é `pt` (`defaultLocale`)

#### Scenario: Falha ao carregar o JSON do idioma
- **WHEN** o carregamento de `messages/<idioma>.json` rejeita
- **THEN** o texto de reserva embutido continua visível, o botão de tentar de novo continua operável e nenhum erro sem tratamento é lançado

#### Scenario: Texto de reserva não diverge do `pt`
- **WHEN** o teste compara o texto de reserva embutido com `RouteError` de `pt.json`
- **THEN** título, descrição e rótulo do botão são idênticos

### Requirement: Página não encontrada é traduzida e leva de volta ao app
`app/not-found.tsx` SHALL mostrar título e descrição traduzidos nos 7 idiomas e links para o início (`/`) e para o
painel (`/dashboard`).

#### Scenario: Endereço inexistente
- **WHEN** `not-found` é renderizado no idioma `es`
- **THEN** aparecem `NotFound.title` de `es.json` e dois links com `href` `/` e `/dashboard`

### Requirement: Carregamento de rota autenticada usa esqueleto sem salto de layout
`loading.tsx` SHALL existir em `dashboard`, `products`, `affiliate-links`, `automations` e `reports`. Cada um SHALL
renderizar `ui/skeleton` dentro da mesma estrutura externa da página (`DashboardShell` no dashboard; `Header` e `main`
com `container mx-auto px-4 py-8` nas demais) e SHALL expor `aria-busy="true"` e um rótulo traduzido apenas para leitor
de tela (`sr-only`), sem spinner bloqueante.

#### Scenario: Esqueleto reproduz o contêiner da página
- **WHEN** `products/loading.tsx` é renderizado
- **THEN** o DOM tem o `Header`, um `main` com as classes `container mx-auto px-4 py-8`, ao menos um `Skeleton`, e o contêiner externo tem `aria-busy="true"`

#### Scenario: Rótulo acessível traduzido
- **WHEN** qualquer um dos 5 `loading.tsx` é renderizado no idioma `ja`
- **THEN** o texto `sr-only` é `Loading.label` de `ja.json`

#### Scenario: Cobertura das rotas
- **WHEN** se lista `loading.tsx` em `packages/frontend/src/app`
- **THEN** existem exatamente os 5 arquivos acima

### Requirement: Fronteiras são acessíveis, RTL e tema escuro
A região de erro e a de "não encontrado" SHALL ser anunciadas por `role="alert"` (erro) e ter um `h1`; SHALL ser
operáveis só por teclado, com anel de foco visível (o `Button` de `ui/` já o aplica); SHALL usar classes lógicas
(`ms-`/`me-`/`text-start`) em vez de `left`/`right`/`ml`/`mr`; e SHALL usar tokens semânticos de `globals.css`
(`bg-background`, `text-foreground`, `text-muted-foreground`, `text-destructive`, `border-border`) sem cor literal.

#### Scenario: Leitor de tela anuncia o erro
- **WHEN** `error.tsx` é renderizado
- **THEN** existe exatamente um elemento com `role="alert"` que contém o título e a descrição

#### Scenario: Só teclado
- **WHEN** o usuário navega com Tab a partir do início da região de erro
- **THEN** o foco passa pelo botão de tentar de novo e pelos links, na ordem visual, sem armadilha de foco

#### Scenario: Sem cor literal nem lado físico
- **WHEN** se busca `error.tsx`, `global-error.tsx`, `not-found.tsx` e os `loading.tsx` por `bg-(gray|red|white|black)`, `text-(gray|red)`, `#[0-9a-f]{3,6}`, `\b(ml|mr|pl|pr|left|right)-`
- **THEN** não há correspondência

#### Scenario: Tema escuro no erro global
- **WHEN** `global-error` é renderizado com `prefers-color-scheme: dark` e sem `ThemeProvider`
- **THEN** o `<html>` recebe a classe `dark` e o texto usa os tokens do tema escuro

### Requirement: Chaves de tradução das fronteiras existem nos 7 idiomas
Os namespaces `RouteError`, `NotFound` e `Loading` SHALL existir em `messages/{ar,en,es,ja,ko,pt,zh}.json` com o mesmo
conjunto de chaves em todos.

#### Scenario: Paridade dos namespaces novos
- **WHEN** o teste compara as chaves de `RouteError`, `NotFound` e `Loading` de cada idioma com as de `pt.json`
- **THEN** não falta nem sobra chave em nenhum dos 7 arquivos e nenhum valor é vazio
