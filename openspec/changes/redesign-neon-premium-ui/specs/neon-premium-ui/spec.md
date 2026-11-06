## ADDED Requirements

### Requirement: Destaque neon com tokens
O destaque visual MUST usar `--primary` e os tokens `--success`/`--warning` definidos em `globals.css`; páginas e
componentes MUST NOT usar cor literal com número (`emerald-500`) nem hex.

#### Scenario: Status operacional
- **WHEN** `/status` mostra um serviço operacional
- **THEN** o indicador usa o token `success`, não `emerald-*`

### Requirement: Marca em todas as rotas públicas
Login, cadastro, docs, `/blog/[slug]` e `/status` MUST exibir `BrandLogo`; `/blog/[slug]` e `/status*` MUST usar
SiteHeader e SiteFooter.

#### Scenario: Artigo do blog
- **WHEN** o visitante abre `/blog/<slug>`
- **THEN** a página mostra o header com a logo, o artigo e o footer

### Requirement: Skip link sem destino quebrado
Toda página que renderiza o SkipLink MUST ter `<main id="conteudo-principal" tabIndex={-1}>`.

#### Scenario: Teclado
- **WHEN** o usuário aciona "pular para o conteúdo" em `/help`
- **THEN** o foco vai para o `<main>`

### Requirement: Estados globais
O app MUST ter `not-found`, `error` e `loading` na raiz de `app/`, sem expor detalhes internos do erro.

#### Scenario: Rota inexistente
- **WHEN** o visitante abre uma URL que não existe
- **THEN** vê a página 404 de marca com link para a Home

### Requirement: Status sem falso negativo
`/status` MUST mostrar estado "Verificando" até a primeira resposta e MUST NOT mostrar serviço degradado ou
indisponível sem confirmação do backend.

#### Scenario: Primeira carga
- **WHEN** `/status` abre e a requisição ainda não respondeu
- **THEN** o card mostra "Verificando" com Skeleton

### Requirement: Movimento respeita preferências
Animações novas MUST respeitar `prefers-reduced-motion`.

#### Scenario: Movimento reduzido
- **WHEN** o sistema operacional pede movimento reduzido
- **THEN** o brilho e as entradas não animam
