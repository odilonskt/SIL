## ADDED Requirements

### Requirement: Toda issue aberta tem destino
Cada uma das 159 issues SHALL constar na matriz de `tasks.md` com um PR, um lote ou uma decisão do dono.

#### Scenario: Conferência da matriz
- **GIVEN** `gh issue list --state open --limit 300 --json number`
- **WHEN** cada número é procurado em `tasks.md` (linha ou faixa)
- **THEN** nenhum número fica sem destino

### Requirement: Lotes seguem prioridade
Issues `mvp`/P0-P1 SHALL ser atacadas antes de `v1.1` e `v2`.

#### Scenario: Ordem dos lotes
- **GIVEN** os lotes de `tasks.md` (grupos 3 a 9)
- **WHEN** um lote `v1.1` ou `v2` é iniciado
- **THEN** não há issue `mvp` dos grupos 3-5 sem PR aberto

### Requirement: Regra de negócio citada, valor comercial intocado
Tarefas que tocam regra SHALL citar o BR-ID e SHALL NOT alterar valores comerciais.

#### Scenario: Canvas
- **GIVEN** tarefa de upload do canvas
- **WHEN** revisada
- **THEN** cita BR-CANV-004 e BR-CANV-010, e o limite por plano segue o de BR-CANV-011 do catálogo

#### Scenario: Chatbot
- **GIVEN** tarefa de cota do chatbot
- **WHEN** revisada
- **THEN** cita BR-CHAT-* de `docs/business-rules/CHATBOT.md` e não introduz número de cota novo

### Requirement: QA avulsa vira critério verificável
As issues #945, #956, #990, #994, #926 e #1003 SHALL ter cenário de aceite.

#### Scenario: Teste pulado (#945)
- **GIVEN** Redis ausente
- **WHEN** `yarn --cwd packages/backend test --testPathPatterns=chatbot`
- **THEN** o e2e aparece como skipped, nunca como passed

#### Scenario: 400 de UUID (#956)
- **GIVEN** uma rota com id que não é UUID
- **WHEN** a API responde
- **THEN** status 400, mensagem em pt-BR e no formato VALIDATION_ERROR

#### Scenario: Estado do chat (#990)
- **GIVEN** o chat integrado
- **WHEN** o front abre a conversa
- **THEN** nenhuma chamada a `/chatbot/state` retorna 404

#### Scenario: Produção (#994)
- **GIVEN** build de produção do front
- **WHEN** a página carrega
- **THEN** o console não mostra `__name is not defined`

#### Scenario: Chave da Shopee (#926)
- **GIVEN** uma chave inválida
- **WHEN** a mensagem aparece em duas gerações seguidas
- **THEN** o texto é igual e sem termo técnico
