## ADDED Requirements

### Requirement: Linguagem visual única em todas as áreas
Todas as telas do site (públicas, autenticação, dashboard, conteúdo, admin e staff) SHALL usar os mesmos tokens e
componentes de interface para raio, borda, sombra, cor e estados de interação, sem estilos avulsos que contradigam o
sistema.

#### Scenario: Mesmo controle em áreas diferentes
- **WHEN** um botão primário aparece na Landing, no Login e em uma tela do dashboard
- **THEN** os três têm o mesmo formato, altura, cor e estados de foco, hover e desabilitado

#### Scenario: Cartões e campos coerentes
- **WHEN** uma tela exibe cartão, campo de texto e seletor lado a lado
- **THEN** os três usam o mesmo raio e a mesma espessura de borda do sistema

### Requirement: Controles com raio moderado e interação discreta
Botões, campos, cartões e seletores SHALL usar o raio moderado do sistema (derivado de `--radius`) com borda de 1 px,
e botões SHALL NOT ter formato de pílula (`rounded-full`) nem animação de escala no clique; a transição de hover e foco
SHALL ser apenas de cor, com duração curta. Pílula fica reservada a `Badge`, chip e avatar.

#### Scenario: Botão do sistema
- **WHEN** `buttonVariants` é renderizado em todas as variantes e tamanhos
- **THEN** a classe resultante não contém `rounded-full`, `active:scale` nem `transition-all`, e o botão mantém altura mínima de 44 px em ponteiro grosseiro

#### Scenario: Pílula só onde permitido
- **WHEN** os arquivos da Landing, da visão geral e do shell são varridos por `rounded-full`
- **THEN** as correspondências estão apenas em `Badge`, avatar ou chip, e cada exceção restante está justificada em `final-audit.md`

### Requirement: Texto fácil de ler
O corpo de texto SHALL ter pelo menos 16 px, o texto auxiliar pelo menos 14 px, entrelinha mínima de 1,5 no texto
corrido e largura de linha entre 45 e 75 caracteres, nos dois temas e em todos os idiomas, inclusive árabe (RTL).

#### Scenario: Parágrafo da Landing
- **WHEN** a Landing exibe um parágrafo de descrição em tela de 1440 px
- **THEN** o texto tem pelo menos 16 px e a linha não passa de 75 caracteres

#### Scenario: Texto auxiliar em formulário
- **WHEN** um campo exibe dica ou mensagem de erro
- **THEN** o texto tem pelo menos 14 px e mantém contraste mínimo de 4,5:1 contra o fundo

### Requirement: Hierarquia de títulos previsível
Cada página SHALL ter exatamente um título de nível 1, e seções SHALL usar títulos em ordem sem pular níveis, com
tamanhos definidos pelo sistema e não por tela.

#### Scenario: Página sem salto de nível
- **WHEN** uma página tem título principal, seções e subseções
- **THEN** os níveis seguem 1, 2, 3 sem pular, e há um único nível 1

### Requirement: Estados de carregamento, vazio e erro consistentes
Toda lista, tabela ou painel que busca dados SHALL exibir o mesmo padrão visual para carregando (skeleton), vazio
(mensagem com a ação seguinte) e erro (alerta com opção de tentar de novo), sem deixar a área em branco.

#### Scenario: Lista sem itens
- **WHEN** uma lista de produtos retorna zero itens
- **THEN** a tela mostra uma mensagem de vazio com a ação principal para criar o primeiro item

#### Scenario: Falha ao carregar
- **WHEN** a busca de dados falha
- **THEN** a tela mostra um alerta anunciado a leitores de tela e um controle para tentar de novo

### Requirement: Navegação com a mesma estrutura em todas as áreas
Cabeçalho, rodapé e navegação lateral SHALL manter a mesma ordem de elementos, os mesmos rótulos e o mesmo
comportamento responsivo em cada área, e o item da página atual SHALL estar marcado visualmente e para tecnologias
assistivas.

#### Scenario: Item ativo na navegação
- **WHEN** o usuário está em uma página listada na navegação
- **THEN** o item correspondente aparece destacado e é exposto como página atual

### Requirement: Acessibilidade e movimento não regridem
O novo visual SHALL manter os requisitos de teclado, contraste e movimento reduzido de `frontend-accessible-motion` e
alvos de toque de pelo menos 44 px em ponteiro grosseiro, sem rolagem horizontal a partir de 320 px.

#### Scenario: Navegação por teclado após a mudança visual
- **WHEN** o usuário percorre uma tela redesenhada com Tab
- **THEN** cada controle mostra indicador de foco com contraste mínimo de 3:1 e a ordem é lógica

#### Scenario: Movimento reduzido
- **WHEN** o sistema do usuário tem "reduzir movimento" ativado
- **THEN** animações de entrada e de interação ocorrem sem movimento, com o mesmo resultado final
