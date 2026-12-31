## ADDED Requirements

### Requirement: Cartão de integração familiar
Cada integração SHALL aparecer como cartão com logo em moldura de 40 px, nome, uma frase do benefício, situação em
palavra e uma única ação ("Conectar" ou "Gerenciar"), agrupada por categoria (lojas, canais, assistentes).

#### Scenario: Cartão do assistente
- **WHEN** a pessoa abre `/settings/mcp`
- **THEN** cada cartão mostra a frase, a situação e uma ação, sem campo de chave

#### Scenario: Situação desconhecida
- **WHEN** a leitura do estado falha
- **THEN** o cartão não afirma "Conectado" nem "Disponível" e há "Tentar de novo"

### Requirement: Configuração só depois do clique
Campos, chaves e passos SHALL aparecer apenas no diálogo ou painel aberto pelo cartão, e o foco SHALL voltar ao cartão
ao fechar. A conexão de um assistente SHALL permitir criar a chave dentro do próprio painel.

#### Scenario: Criar chave sem sair
- **WHEN** a pessoa cria a chave no painel do assistente
- **THEN** a chave aparece uma vez para copiar e a tela não muda

#### Scenario: Teclado
- **WHEN** a pessoa abre e fecha o painel só com teclado
- **THEN** o foco fica preso no painel enquanto aberto e volta ao cartão depois
