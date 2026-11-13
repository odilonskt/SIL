## ADDED Requirements

### Requirement: /uploads/* é servido com nosniff e depois do helmet
As respostas do estático de uploads SHALL trazer `X-Content-Type-Options: nosniff` e `Cross-Origin-Resource-Policy:
cross-origin`, e o helmet SHALL ser registrado antes do estático em `main.ts`.

#### Scenario: Resposta de um avatar
- **WHEN** se faz GET de um arquivo sob o prefixo de uploads
- **THEN** a resposta tem `x-content-type-options: nosniff` e `cross-origin-resource-policy: cross-origin`

### Requirement: Avatar com cabeçalho válido e conteúdo inválido é rejeitado
`detectImageType` SHALL devolver `null` (e o upload responder 400) quando a assinatura inicial é de JPEG/PNG/WEBP mas a
estrutura do arquivo é inválida.

#### Scenario: Imagens válidas
- **WHEN** o buffer é um JPEG, PNG ou WEBP estruturalmente completo
- **THEN** devolve o tipo correspondente

#### Scenario: Só o cabeçalho
- **WHEN** o buffer é apenas a assinatura (JPEG `FFD8FF`, PNG de 8 bytes, `RIFF....WEBP`) seguida de lixo
- **THEN** devolve `null`

#### Scenario: Truncado ou com comprimento incoerente
- **WHEN** o JPEG não termina em EOI, o PNG não termina em IEND ou o tamanho RIFF difere do arquivo
- **THEN** devolve `null`

#### Scenario: Upload via controller
- **WHEN** o upload tem assinatura válida e corpo inválido
- **THEN** 400 com mensagem de formato inválido, sem gravar arquivo
