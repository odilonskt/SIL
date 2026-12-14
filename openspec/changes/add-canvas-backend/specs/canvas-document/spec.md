## ADDED Requirements

### Requirement: Formato fechado define largura e altura

O documento SHALL ter `format` em `feed` (1080x1080), `stories` (1080x1920) ou `status` (1080x1920), e `width` e
`height` SHALL ser iguais aos do formato (BR-CANV-001). Qualquer outro valor SHALL responder 400.

#### Scenario: Dimensão diferente do formato

- **WHEN** um documento `format: "feed"` com `width: 1080` e `height: 1920` é validado
- **THEN** a validação falha com erro em `height` e a rota responde 400

#### Scenario: Formato desconhecido

- **WHEN** o documento traz `format: "banner"`
- **THEN** a validação falha em `format`

### Requirement: Tipos e quantidade de camadas

O documento SHALL aceitar camadas `image`, `text`, `price_badge` e `logo`, no máximo `CANVAS_MAX_LAYERS` (30)
(BR-CANV-002), e o JSON SHALL ter no máximo `CANVAS_MAX_DOCUMENT_BYTES` = 256*1024 bytes (BR-CANV-003).

#### Scenario: Camada 31

- **WHEN** um documento com 31 camadas é validado
- **THEN** a validação falha; com 30 camadas passa

#### Scenario: Tamanho do documento

- **WHEN** o JSON tem 256*1024 bytes e, em outro caso, 256*1024 + 1 bytes
- **THEN** o primeiro é aceito e o segundo é recusado (413 na rota)

### Requirement: Imagem só por uploadId

Camadas `image` e `logo` SHALL referenciar `uploadId` (UUID) e SHALL NOT aceitar `url`, `src` nem base64 (BR-CANV-004).

#### Scenario: Camada com url

- **WHEN** uma camada `image` traz `url: "https://x/a.png"` ou `uploadId` que não é UUID
- **THEN** a validação falha e a rota responde 400

### Requirement: aiGenerated obrigatório e propriedade desconhecida recusada

Cada camada SHALL ter `aiGenerated` booleano (BR-CANV-006), e propriedade fora do DTO, em qualquer nível, SHALL ser
recusada pelo `ValidationPipe` global com `whitelist` e `forbidNonWhitelisted` (BR-CANV-007).

#### Scenario: Camada sem aiGenerated

- **WHEN** uma camada `text` não traz `aiGenerated`
- **THEN** a validação falha em `layers.0.aiGenerated`

#### Scenario: Propriedade extra

- **WHEN** uma camada traz `onclick: "x"`
- **THEN** a resposta é 400 citando a propriedade não permitida

### Requirement: Mock da API sem endpoint falso em produção

O repositório SHALL ter, para cada rota planejada, fixtures JSON de resposta de sucesso e de erro (400, 403, 404, 409,
413, 429) validadas por teste contra os DTOs, e `docs/CANVAS_CONTRATO.md` SHALL ter a tabela de rotas. Nenhum controller
ou rota de mock SHALL existir no build de produção.

#### Scenario: Fixture divergente do DTO

- **WHEN** uma fixture de sucesso viola o DTO (por exemplo, `uploadId` ausente)
- **THEN** `yarn --cwd packages/backend test --testPathPatterns=canvas` falha

#### Scenario: Sem rota falsa

- **WHEN** o backend sobe com `NODE_ENV=production`
- **THEN** nenhuma rota `/canvas/*` responde com fixture
