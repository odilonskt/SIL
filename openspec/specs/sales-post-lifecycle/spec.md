# sales-post-lifecycle Specification

## Purpose

Define os estados válidos de um post de venda (e de seus alvos de publicação) e as transições permitidas entre eles, para que nenhuma parte do sistema possa colocar um post em um estado inconsistente ou pular uma etapa do fluxo de aprovação e disparo.

## Requirements

### Requirement: Estados válidos de um post de venda
Um post de venda SHALL estar sempre em exatamente um dos estados: rascunho, agendado, cancelado, enviado ou falhou. O sistema SHALL rejeitar qualquer tentativa de atribuir um estado fora desse conjunto.

#### Scenario: Post criado manualmente ou por campanha automática nasce já agendado
- **WHEN** um usuário cria um post de venda manualmente, ou uma campanha no modo automático dispara um post
- **THEN** o post é criado diretamente no estado agendado, sem passar por rascunho

#### Scenario: Post criado por campanha semi-automática nasce como rascunho
- **WHEN** uma campanha no modo semi-automático dispara um post
- **THEN** o post é criado no estado de rascunho, pendente de aprovação explícita do dono

### Requirement: Transições de estado seguem uma ordem permitida
Uma transição de estado de post de venda SHALL só ocorrer através de uma ação explícita (aprovar, rejeitar, resultado de disparo) e SHALL respeitar a máquina de estados definida pelos cenários abaixo — nunca pulando uma etapa nem saindo de um estado final.

#### Scenario: Aprovação move rascunho para agendado
- **WHEN** o dono aprova um post de venda que está em rascunho e todas as conexões envolvidas continuam ativas e pertencentes a ele
- **THEN** o post e seus alvos de publicação passam para o estado agendado

#### Scenario: Aprovação falha se uma conexão foi desativada
- **WHEN** o dono aprova um post de venda cujo alvo de publicação usa uma conexão social que foi desativada ou deixou de pertencer a ele desde a criação do rascunho
- **THEN** a aprovação é recusada e o post permanece em rascunho

#### Scenario: Rejeição move rascunho para cancelado
- **WHEN** o dono rejeita um post de venda que está em rascunho
- **THEN** o post e seus alvos de publicação passam para o estado cancelado

#### Scenario: Uma nova tentativa de disparo recupera um post que tinha falhado
- **WHEN** um post de venda em estado falhou tem uma nova tentativa de disparo (automática, por retry) e dessa vez todos os alvos pendentes são publicados com sucesso
- **THEN** o post passa do estado falhou para o estado enviado

#### Scenario: Tentativa de transição inválida é rejeitada
- **WHEN** qualquer ação tenta mover um post de um estado final (cancelado ou enviado) para outro estado, ou mover um post diretamente de rascunho para enviado ou falhou
- **THEN** o sistema rejeita a transição e o estado do post não muda

### Requirement: Campanhas seguem o mesmo contrato de estado dos posts que geram
Uma campanha de automação que gera posts de venda SHALL propagar o resultado de disparo de cada post gerado (enviado/falhou) sem permitir que o estado agregado da campanha contradiga o estado individual de seus posts.

#### Scenario: Post de uma campanha falha ao disparar
- **WHEN** o disparo de um post de venda originado de uma campanha falha
- **THEN** o post é marcado como falhou e a campanha reflete essa falha em seu histórico, sem reenviar automaticamente sem nova aprovação
