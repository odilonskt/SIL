## MODIFIED Requirements

### Requirement: Estados válidos de um post de venda
Um post de venda SHALL estar sempre em exatamente um dos estados: rascunho, agendado, assistido, cancelado, enviado ou falhou. O estado assistido SHALL significar que ao menos um destino aguarda o envio manual confirmado pelo dono. O sistema SHALL rejeitar qualquer tentativa de atribuir um estado fora desse conjunto.

#### Scenario: Post criado manualmente ou por campanha automática nasce já agendado
- **WHEN** um usuário cria um post de venda manualmente, ou uma campanha no modo automático dispara um post
- **THEN** o post é criado diretamente no estado agendado, sem passar por rascunho

#### Scenario: Post criado por campanha semi-automática nasce como rascunho
- **WHEN** uma campanha no modo semi-automático dispara um post
- **THEN** o post é criado no estado de rascunho, pendente de aprovação explícita do dono

#### Scenario: Post com destino assistido aguarda o dono
- **WHEN** o disparo de um post termina sem destino agendado pendente e com ao menos um destino assistido
- **THEN** o post fica no estado assistido até o dono confirmar o envio de todos os destinos assistidos
