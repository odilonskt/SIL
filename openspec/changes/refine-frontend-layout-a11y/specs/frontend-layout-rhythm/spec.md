# Spec Delta

## Purpose

Define o espaçamento entre componentes e o comportamento responsivo das telas públicas, de autenticação e do shell do dashboard, para que a interface seja limpa e utilizável de 320 px a telas largas sem cada tela decidir o seu próprio ritmo.

## ADDED Requirements

### Requirement: O espaçamento segue uma escala nomeada
O espaçamento entre seções, entre cartões e dentro de cartões, e as margens laterais da página SHALL usar valores de uma escala única e nomeada, e SHALL NOT usar valores avulsos definidos tela a tela. O espaço entre blocos irmãos SHALL ser maior ou igual ao espaço interno dos blocos.

#### Scenario: Duas telas com o mesmo tipo de bloco
- **WHEN** duas telas desta fatia exibem o mesmo tipo de bloco (por exemplo, um cartão de formulário)
- **THEN** o espaço interno e o espaço até o bloco vizinho são idênticos nas duas telas

#### Scenario: Margem lateral em tela pequena
- **WHEN** a tela tem 320 px de largura
- **THEN** o conteúdo mantém margem lateral de pelo menos 16 px em ambos os lados

### Requirement: Texto corrido tem medida de leitura limitada
Blocos de texto corrido SHALL ter largura máxima que mantenha cerca de 45 a 75 caracteres por linha, e títulos SHALL ter espaço acima maior que o espaço abaixo, para que o título se associe ao conteúdo que ele introduz.

#### Scenario: Tela larga
- **WHEN** a tela tem 1440 px de largura
- **THEN** um parágrafo de texto corrido não se estende por toda a largura da página

### Requirement: Nenhuma rolagem horizontal da página
O conteúdo de cada tela desta fatia SHALL caber na largura da janela, sem rolagem horizontal da página, a partir de 320 px de largura, inclusive com zoom de 200%. Tabelas ou elementos largos SHALL rolar dentro do seu próprio contêiner.

#### Scenario: Largura mínima
- **WHEN** a tela é aberta com 320 px de largura
- **THEN** a página não tem rolagem horizontal

#### Scenario: Zoom de 200%
- **WHEN** o usuário amplia o texto e a página em 200% em uma janela de 1280 px
- **THEN** nenhum conteúdo é cortado nem sobreposto, e nenhuma função deixa de estar disponível

### Requirement: A navegação principal é alcançável em qualquer largura
Todo destino da navegação principal do cabeçalho público SHALL estar alcançável em qualquer largura de tela, e toda função do cabeçalho do shell do dashboard (incluindo a busca) SHALL estar disponível em qualquer largura. Em telas pequenas, a navegação SHALL ficar em um controle que o usuário abre e fecha, operável por teclado.

#### Scenario: Cabeçalho público em tela pequena
- **WHEN** a Landing é aberta com 390 px de largura
- **THEN** existe um controle para abrir a navegação, e todos os destinos que aparecem em telas largas estão nela

#### Scenario: Busca no shell em tela pequena
- **WHEN** o usuário autenticado abre o dashboard com 390 px de largura
- **THEN** a busca de produtos está acessível, sem precisar ampliar a janela

#### Scenario: Menu aberto por teclado
- **WHEN** o usuário abre a navegação em tela pequena usando só o teclado
- **THEN** o foco vai para dentro da navegação, Esc a fecha e o foco volta ao controle que a abriu

### Requirement: O layout se espelha em idiomas da direita para a esquerda
Nas telas desta fatia, posicionamento e espaçamento que dependem do lado (ícones dentro de campos, controles no canto da tela, margens) SHALL seguir a direção do texto da página, de modo que em um idioma da direita para a esquerda o layout apareça espelhado e sem sobreposição.

#### Scenario: Campo com ícone em idioma RTL
- **WHEN** a página é exibida em árabe
- **THEN** o ícone de um campo e o texto digitado não se sobrepõem, e o ícone fica no lado inicial do campo

#### Scenario: Controle no canto da tela
- **WHEN** a página de Login é exibida em árabe
- **THEN** o alternador de tema fica no canto oposto ao do idioma da esquerda para a direita

### Requirement: Alvos de toque têm tamanho mínimo
Todo controle interativo desta fatia SHALL ter área acionável de pelo menos 44 por 44 pixels CSS em dispositivos de ponteiro grosseiro (toque), e SHALL ter pelo menos 24 por 24 pixels CSS em qualquer dispositivo.

#### Scenario: Botão pequeno em tela de toque
- **WHEN** a tela é exibida em um dispositivo de toque
- **THEN** botões de tamanho reduzido e botões de ícone têm área acionável de pelo menos 44 por 44 pixels

#### Scenario: Controles adjacentes
- **WHEN** dois controles ficam lado a lado
- **THEN** suas áreas acionáveis não se sobrepõem
