## ADDED Requirements

### Requirement: Exportação PNG em fila

`POST /canvas/designs/:id/export` SHALL criar um `CanvasExport` e enfileirar um job BullMQ com `jobId` determinístico
(mesmo pedido pendente não duplica), 3 tentativas com backoff, `removeOnComplete` e `removeOnFail`, concorrência de 1 a
2 e timeout. A arte SHALL ser do usuário (404 senão).

#### Scenario: Pedido repetido

- **WHEN** o mesmo usuário pede duas vezes a exportação da mesma versão da arte enquanto a primeira está pendente
- **THEN** existe um só job e as duas respostas apontam para o mesmo `CanvasExport` (200/202)

#### Scenario: Falha transitória

- **WHEN** o render falha na 1ª tentativa
- **THEN** há nova tentativa com backoff, no máximo 3, e depois o export fica `FAILED` com motivo sem dado interno

### Requirement: Saída PNG limitada

O PNG SHALL ter as dimensões do formato e até 8 MB; as imagens SHALL vir só do armazenamento do SIL (nunca URL externa)
e as fontes SHALL ser locais com licença OFL (BR-CANV-013).

#### Scenario: Dimensões

- **WHEN** uma arte `stories` é exportada
- **THEN** o PNG tem 1080x1920

#### Scenario: PNG acima de 8 MB

- **WHEN** o render passa de 8 MB
- **THEN** o export fica `FAILED` e o arquivo não é entregue

#### Scenario: Nenhuma rede

- **WHEN** o render roda
- **THEN** nenhuma requisição HTTP externa é feita (teste com rede bloqueada)

### Requirement: Consulta e entrega

`GET /canvas/exports/:id` SHALL retornar estado e, quando pronto, URL assinada do PNG; export de outro usuário SHALL
responder 404. Não há limite por plano por enquanto, só rate limit (429).

#### Scenario: Export de outro usuário

- **WHEN** B consulta o export de A
- **THEN** a resposta é 404

#### Scenario: Excesso de pedidos

- **WHEN** o usuário passa do limite de taxa de exportação
- **THEN** a resposta é 429
