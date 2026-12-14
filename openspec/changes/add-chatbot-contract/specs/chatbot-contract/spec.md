## ADDED Requirements

### Requirement: Mensagem tem forma fechada e tamanho máximo técnico

O sistema SHALL definir a mensagem do chat com `role` (`user` ou `assistant`), `text` com no máximo `CHAT_MAX_MESSAGE_LENGTH` caracteres, `sources` e `createdAt`, e SHALL recusar campo desconhecido (BR-CHAT-001).

#### Scenario: Texto acima do limite

- **WHEN** uma mensagem tem `text` com `CHAT_MAX_MESSAGE_LENGTH + 1` caracteres
- **THEN** o schema da mensagem e o DTO de envio recusam

#### Scenario: Papel inválido na mensagem

- **WHEN** a mensagem tem `role = "system"`
- **THEN** o schema recusa

### Requirement: O cliente envia só texto e conversa

O DTO `SendChatMessageDto` SHALL aceitar apenas `text` (obrigatório, não vazio, com o limite) e `conversationId` (opcional, UUID); `role`, `sources`, `createdAt` e `userId` SHALL ser recusados (BR-CHAT-001, BR-CHAT-003).

#### Scenario: Papel não-usuário no corpo

- **WHEN** o corpo traz `role: "assistant"` e passa pelo `ValidationPipe` global
- **THEN** a validação falha com erro de propriedade não permitida

#### Scenario: Campo userId no corpo

- **WHEN** o corpo traz `userId`
- **THEN** a validação falha e o campo nunca chega ao serviço

#### Scenario: Texto vazio

- **WHEN** `text` é vazio ou só espaços
- **THEN** a validação falha

### Requirement: Só ferramentas da allowlist, com parâmetros estritos

O sistema SHALL expor exatamente `pesquisar_produto` (read), `tendencias_mercado` (read), `gerar_anuncio` (propose), `abrir_no_canvas` (propose) e `agendar_post` (act, só cria ação pendente), cada uma com schema Zod `.strict()` e nível de efeito (BR-CHAT-002, BR-CHAT-004). Nenhum schema SHALL ter campo `userId`.

#### Scenario: Ferramenta desconhecida

- **WHEN** uma chamada pede a ferramenta `apagar_conta`
- **THEN** a validação da chamada recusa

#### Scenario: Parâmetro fora do schema

- **WHEN** `pesquisar_produto` recebe um tipo errado ou um campo não declarado
- **THEN** o schema da ferramenta recusa

#### Scenario: userId nos parâmetros

- **WHEN** qualquer ferramenta recebe `userId` nos parâmetros
- **THEN** o schema recusa por campo extra, e um teste varre os schemas e falha se algum declarar `userId`

#### Scenario: Níveis de efeito

- **WHEN** se lê o registro de ferramentas
- **THEN** cada uma tem exatamente um efeito entre `read`, `propose` e `act`, e `agendar_post` é a única `act`

#### Scenario: Ferramenta futura

- **WHEN** um teste acrescenta uma entrada ao registro com a mesma forma
- **THEN** ela valida sem alterar o tipo do contrato

### Requirement: Etapas do funil vêm de dado existente

O sistema SHALL declarar as etapas ordenadas `pesquisado`, `anuncio_criado`, `arte_criada`, `agendado`, `publicado`, `com_cliques`, cada uma com a fonte do mapeamento em design.md, sem tabela paralela (BR-CHAT-005). `arte_criada` SHALL constar sem fonte e nunca ser derivada de `SalesPost.imageUrl`.

#### Scenario: Fonte de cada etapa

- **WHEN** se lê o mapeamento do funil
- **THEN** `pesquisado` aponta `AffiliateLink` com `productId`; `anuncio_criado` aponta `AiGeneration` com `productId` ou `SalesPost` `DRAFT`; `agendado` aponta `SalesPost.scheduledAt`; `publicado` aponta `SalesPostTarget` `SENT`; `com_cliques` aponta `AffiliateLinkClick` sem bot

#### Scenario: Arte sem fonte

- **WHEN** se lê a fonte de `arte_criada`
- **THEN** ela é nula e nenhuma fonte cita `imageUrl`

#### Scenario: Ordem

- **WHEN** se lista as etapas
- **THEN** a ordem é exatamente a declarada acima

### Requirement: Eventos de stream são fechados e erro não vaza detalhe

O sistema SHALL definir a união discriminada por `type` com `text`, `tool`, `proposed_action`, `end` e `error`, cada um `.strict()`; o evento `error` SHALL ter só `code` e `message` e SHALL NOT aceitar `stack` (BR-CHAT-006).

#### Scenario: Cada evento valida

- **WHEN** se valida um exemplo de cada tipo de evento
- **THEN** todos passam, e um tipo desconhecido é recusado

#### Scenario: Erro sem stack

- **WHEN** um evento `error` traz `stack`
- **THEN** o schema recusa

### Requirement: Fixture única valida contra os schemas

A fixture `fixtures/conversation.fixture.json` SHALL conter uma conversa com chamada de ferramenta, ação proposta e sequência de stream, e SHALL validar nos schemas (backend e frontend usam o mesmo arquivo).

#### Scenario: Fixture válida

- **WHEN** o spec carrega a fixture
- **THEN** mensagens, eventos e chamadas passam nos schemas

### Requirement: Contrato sem promessa de venda nem valor de cota

O contrato SHALL NOT definir texto que prometa venda ou comissão (BR-CHAT-007, BR-CONT-001) nem valores de cota por plano (BR-CHAT-008, aberta).

#### Scenario: Sem cota no código

- **WHEN** se busca em `contract/` por limite de mensagens por plano
- **THEN** nada é encontrado; só `CHAT_MAX_MESSAGE_LENGTH` existe
