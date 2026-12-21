## ADDED Requirements

### Requirement: Artes pertencem ao usuário

As rotas `POST /canvas/designs`, `GET /canvas/designs`, `GET|PATCH|DELETE /canvas/designs/:id` e
`POST /canvas/designs/:id/duplicate` SHALL exigir login, validar `:id` com `ParseUUIDPipe` e consultar com
`where: { id, userId }`. Arte de outro usuário SHALL responder 404 (BR-CANV-009).

#### Scenario: Arte de outro usuário

- **WHEN** B faz `GET`, `PATCH`, `DELETE` ou `duplicate` no id de uma arte de A
- **THEN** a resposta é 404 e nada muda

#### Scenario: Id inválido

- **WHEN** `GET /canvas/designs/abc`
- **THEN** a resposta é 400

#### Scenario: Sem login

- **WHEN** qualquer rota é chamada sem sessão
- **THEN** a resposta é 401

### Requirement: Listagem paginada e filtrada

`GET /canvas/designs` SHALL ser paginado, aceitar filtro `format` e listar só `isTemplate = false`.

#### Scenario: Filtro e modelos

- **WHEN** o usuário tem 2 artes `feed`, 1 `stories` e 1 modelo, e pede `?format=feed`
- **THEN** recebe as 2 artes `feed` e nenhum modelo; `?format=banner` responde 400

#### Scenario: Estado vazio

- **WHEN** o usuário não tem artes
- **THEN** a resposta é 200 com lista vazia e total 0

### Requirement: Limite de artes por plano

O sistema SHALL recusar com 403 a criação (e a duplicação) acima de `Plan.maxCanvasDesigns` (coluna opcional, `null` =
sem limite), lido por `PlanAccessService`, com contagem e criação na mesma transação para não passar do limite sob
requisições simultâneas. Modelos não contam (BR-CANV-011). O valor por plano é decisão do dono e SHALL NOT ser inventado
nesta change.

#### Scenario: Limite atingido

- **WHEN** o plano tem `maxCanvasDesigns = 2`, o usuário tem 2 artes e cria a 3ª
- **THEN** a resposta é 403 e nenhuma arte é criada

#### Scenario: Corrida

- **WHEN** com 1 vaga restante, duas criações simultâneas chegam
- **THEN** exatamente uma responde 201 e a outra 403

#### Scenario: Sem limite

- **WHEN** `maxCanvasDesigns` é `null`
- **THEN** a criação nunca é recusada por plano

### Requirement: Documento válido e corpo grande o bastante

O documento salvo SHALL obedecer ao contrato (BR-CANV-001 a 004, 006, 007), e as rotas com documento SHALL aceitar
corpo de pelo menos `CANVAS_MAX_DOCUMENT_BYTES` (o padrão de 100 KB do Express não basta); corpo acima do limite do parser, 413.

#### Scenario: Documento de 200 KB

- **WHEN** `POST /canvas/designs` recebe um documento válido de 200 KB
- **THEN** a resposta é 201 (não 413)

#### Scenario: Documento acima de 256 KB que coube no parser

- **WHEN** o documento passa de 256*1024 bytes mas o corpo cabe no limite do parser
- **THEN** a resposta é 400 com `code` `CANVAS_DOCUMENT_TOO_LARGE`

#### Scenario: Corpo acima do limite do parser

- **WHEN** o corpo passa de `CANVAS_MAX_DOCUMENT_BYTES` + 16 KB
- **THEN** a resposta é 413

### Requirement: Rate limit

As rotas de escrita SHALL ter limite de taxa; excedido, 429.

#### Scenario: Excesso de criações

- **WHEN** o usuário passa do limite de taxa
- **THEN** a resposta é 429
