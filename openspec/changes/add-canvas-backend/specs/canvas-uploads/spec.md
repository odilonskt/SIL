## ADDED Requirements

### Requirement: Validação do arquivo pelos bytes

O upload SHALL detectar o tipo real pelos bytes e aceitar só jpeg, png e webp (nunca SVG), até 10 MB e até 4096x4096
(BR-CANV-010). Extensão ou `Content-Type` enviados pelo cliente SHALL NOT ser usados como prova.

#### Scenario: SVG ou arquivo disfarçado

- **WHEN** um SVG, ou um `.png` cujos bytes são HTML, é enviado
- **THEN** a resposta é 400 e nada é gravado

#### Scenario: Limites de tamanho

- **WHEN** o arquivo tem 10 MB + 1 byte, ou 5000x4000 pixels
- **THEN** a resposta é 413 no primeiro caso e 400 no segundo

### Requirement: Confirmação de direitos registrada

O upload SHALL exigir `rightsConfirmed` estritamente igual a `"true"` e gravar a confirmação com data
(`rightsConfirmedAt`).

#### Scenario: Direitos não confirmados

- **WHEN** `rightsConfirmed` falta, é `"false"`, `"1"` ou `"TRUE"`
- **THEN** a resposta é 400 e nada é gravado

#### Scenario: Confirmado

- **WHEN** `rightsConfirmed` é `"true"`
- **THEN** o `CanvasUpload` guarda `rightsConfirmedAt` e o `userId`

### Requirement: Armazenamento privado e URL assinada

O arquivo SHALL ficar em disco privado configurável por variável validada no Zod, fora de `/uploads` público, atrás da
interface `CanvasStorage`. O acesso SHALL ser por URL assinada com HMAC válida por 10 minutos, comparada com
`timing-safe-equal`.

#### Scenario: Acesso direto

- **WHEN** o caminho do arquivo é pedido sem assinatura, com assinatura errada ou expirada (10 min)
- **THEN** a resposta é 403 (ou 404 para upload de outro usuário) e nenhum byte é servido

#### Scenario: URL válida

- **WHEN** o dono pede a URL assinada e a usa em 9 minutos
- **THEN** recebe o arquivo com `Content-Type` fixo da imagem e `X-Content-Type-Options: nosniff`

### Requirement: uploadId das camadas é do usuário

Ao salvar arte ou modelo, todo `uploadId` das camadas SHALL pertencer ao usuário (BR-CANV-004, 009).

#### Scenario: uploadId de outro usuário

- **WHEN** A salva uma arte com `uploadId` de B
- **THEN** a resposta é 404 e a arte não é criada

### Requirement: Rate limit de upload

A rota de upload SHALL ter limite de taxa por usuário e responder 429 ao excedê-lo.

#### Scenario: Excesso de uploads

- **WHEN** o usuário passa do limite de taxa de upload
- **THEN** a resposta é 429
