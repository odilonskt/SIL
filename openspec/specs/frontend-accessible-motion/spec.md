# frontend-accessible-motion Specification

## Purpose

Define o padrão de acessibilidade, transição visual e densidade de interface que toda tela autenticada do dashboard deve seguir, para que a experiência seja consistente, fluida e utilizável por teclado e leitor de tela, sem depender de cada tela reinventar sua própria solução.

## Requirements

### Requirement: Estado de carregamento é sempre visível e não bloqueante
Toda ação assíncrona iniciada pelo usuário (carregar lista, salvar formulário, gerar link, aprovar post) SHALL exibir um indicador de carregamento proporcional ao elemento afetado (skeleton, spinner local ou estado de botão), e SHALL manter o restante da interface interativo quando a ação não depende de seu resultado.

#### Scenario: Lista carrega dados
- **WHEN** uma tela solicita uma lista de recursos ao backend
- **THEN** um estado de carregamento é exibido no lugar da lista até a resposta chegar, sem travar outras áreas da tela

#### Scenario: Ação de salvar está em andamento
- **WHEN** o usuário submete um formulário
- **THEN** o botão de ação indica que está processando e é desabilitado para novo clique, evitando duplo envio

### Requirement: Navegação e ações são operáveis por teclado
Todo elemento interativo (botão, link, campo, item de menu) SHALL ser alcançável e acionável via teclado, em uma ordem de tabulação previsível, com indicador de foco visível.

#### Scenario: Usuário navega sem mouse
- **WHEN** um usuário navega pela tela usando apenas Tab e Enter
- **THEN** todo controle interativo recebe foco visível em sequência lógica e pode ser acionado

### Requirement: Contraste de texto atende ao mínimo de legibilidade
Todo texto SHALL manter contraste mínimo de 4.5:1 contra seu fundo (ou 3:1 para texto grande/ícones), em tema claro e escuro, usando os tokens semânticos já definidos no projeto em vez de cores literais.

#### Scenario: Texto em tema escuro
- **WHEN** a interface é exibida em tema escuro
- **THEN** todo texto e ícone informativo mantém o contraste mínimo exigido

### Requirement: Transições de interface são suaves e respeitam preferência de movimento reduzido
Mudanças de estado visual (abrir modal, trocar aba, expandir seção) SHALL usar uma transição suave e de curta duração, e SHALL ser substituídas por uma transição instantânea quando o usuário tiver preferência de movimento reduzido ativada no sistema operacional.

#### Scenario: Usuário com movimento reduzido ativado
- **WHEN** o usuário tem a preferência de sistema "reduzir movimento" ativada
- **THEN** as transições de interface ocorrem sem animação, mantendo o resultado final idêntico
