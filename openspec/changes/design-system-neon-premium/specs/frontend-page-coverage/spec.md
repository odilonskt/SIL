## ADDED Requirements

### Requirement: Logo SIL em destaque na Home
O herói da Home SHALL renderizar `BrandLogo variant="horizontal"` com o símbolo de pelo menos 48 px de altura e o nome
legível nos dois temas, como primeiro elemento visual do herói. Ele SHALL NOT começar invisível no HTML do servidor. A
logo SHALL continuar vindo só de `components/brand/brand-logo.tsx`.

#### Scenario: Logo no herói
- **WHEN** o visitante abre `/` a 390 px e a 1440 px, no tema claro e no escuro
- **THEN** o herói mostra o símbolo e o nome SIL, e a logo tem um único nome acessível

### Requirement: Afirmações verdadeiras ou rotuladas
Toda página pública tocada (Home, Docs, Blog, Status, Login, Cadastro) SHALL mostrar só afirmações verdadeiras para o
produto. Número, oferta, preço, depoimento ou métrica ilustrativa SHALL levar o rótulo visível "Exemplo" (traduzido).
O Blog SHALL NOT mostrar contagem de leitura, visualização ou curtida sem dado real.

#### Scenario: Número sem fonte
- **WHEN** a revisão encontra na Home um número que nenhuma rota do backend devolve
- **THEN** o número tem o rótulo "Exemplo" ao lado ou é removido

### Requirement: Cada página recebe só a lacuna da sua linha
As mudanças SHALL se limitar à tabela D5 de `design.md`. Dashboard SHALL manter os dados sem animação de entrada. Login e
Cadastro SHALL ter uma única entrada do cartão (≤ 400 ms) e nenhuma animação de erro. Produtos SHALL manter
`safeImageUrl` e `referrerPolicy="no-referrer"`. Perfil SHALL anunciar o salvamento pela `LiveRegion`. Docs SHALL NOT
animar o conteúdo dos artigos.

#### Scenario: Perfil salvo
- **WHEN** o usuário salva o perfil com sucesso
- **THEN** a `LiveRegion` anuncia `Live.saved` e o foco continua no formulário

#### Scenario: Dashboard sem animação de dados
- **WHEN** a visão geral do dashboard carrega ou atualiza no ciclo de 30 s
- **THEN** os números são trocados sem animação de entrada

### Requirement: Nenhuma regressão de acessibilidade ou layout
Toda página tocada SHALL passar no `scripts/a11y-audit.js` (sem rolagem horizontal, foco ≥ 3:1, sem violação séria ou
crítica do axe) a 320, 768 e 1440 px, claro e escuro, em `pt` e `ar`. Texto novo SHALL existir nos 7 arquivos de `messages/`.

#### Scenario: Auditoria em RTL
- **WHEN** o roteiro de `docs/FRONTEND_UI.md` roda em `/` com `NEXT_LOCALE=ar` a 320 px
- **THEN** `overflow.horizontalScroll` é `false` e `axe.violations` está vazio
