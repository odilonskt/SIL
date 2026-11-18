## ADDED Requirements

### Requirement: A Z-API só é usada depois do aceite explícito do termo de risco

O sistema SHALL recusar com 403 `POST /zapi/groups/discover` e `POST /zapi/connections` para quem não tem `ZapiConsent`,
e `ZapiSendService` SHALL NOT chamar a Z-API para quem não o tem. `POST /zapi/consent` SHALL exigir `acceptRisks === true`
e registrar a versão dos termos e uma linha de auditoria.

#### Scenario: Sem aceite

- **WHEN** um usuário sem `ZapiConsent` tenta conectar um grupo
- **THEN** a resposta é 403 e nenhuma chamada à Z-API é feita

#### Scenario: Aceite recusado

- **WHEN** `POST /zapi/consent` chega com `acceptRisks` diferente de `true`
- **THEN** a resposta é 400 e nada é gravado

### Requirement: Só se conecta e só se publica em grupo onde o bot é admin e só admin fala

O sistema SHALL conectar um grupo apenas se o número da instância for administrador (ou criador) e `adminOnlyMessage`
for `true`, e SHALL repetir a conferência antes de cada envio. Resposta da Z-API sem `adminOnlyMessage` booleano SHALL
ser tratada como reprovação.

#### Scenario: Grupo aberto a todos

- **WHEN** o grupo tem `adminOnlyMessage: false`
- **THEN** a conexão responde 422 com `GROUP_NOT_ADMIN_ONLY` e nada é gravado

#### Scenario: Bot perdeu o admin depois de conectado

- **WHEN** um post é despachado e o bot deixou de ser administrador
- **THEN** o destino falha com a mensagem do motivo, sem retry, sem gastar cota anti-banimento e sem `send-text`

### Requirement: As rotas da Z-API são exclusivas e não vazam credencial

Toda conexão `WHATSAPP_ZAPI` SHALL ser criada por `POST /zapi/connections`; `POST /automation/connections` com essa
plataforma SHALL responder 400. A credencial SHALL ser gravada cifrada e nenhuma rota SHALL devolvê-la.

#### Scenario: Caminho genérico

- **WHEN** alguém cria uma conexão `WHATSAPP_ZAPI` por `/automation/connections`
- **THEN** a resposta é 400 apontando `POST /zapi/connections` e nada é gravado

### Requirement: Limites anti-banimento em todo envio

`ZapiSendService` SHALL aplicar, nesta ordem e sem consumir cota em recusa: aceite, silêncio 22h-7h (Brasília),
grupo aprovado, teto diário do plano, aquecimento de número novo, teto por hora e intervalo mínimo com variação
aleatória. Sem Redis, SHALL NOT enviar. Só intervalo mínimo e guarda indisponível SHALL ser transitórios (`retryable`).

#### Scenario: Teto diário do plano

- **WHEN** o usuário já fez `maxZapiSendsPerDay` envios no dia (Brasília)
- **THEN** o envio falha com mensagem fixa, sem retry, e a Z-API não recebe `send-text`

#### Scenario: Redis fora do ar

- **WHEN** a guarda não consegue executar o script de reserva
- **THEN** o envio não acontece e o resultado é `retryable`

#### Scenario: Plano sem Z-API

- **WHEN** `maxZapiSendsPerDay` do plano é 0
- **THEN** conectar responde 403 e publicar falha sem enviar

### Requirement: Pareamento do número por QR Code, sem gravar credencial

`POST /zapi/instance/pairing` SHALL exigir os mesmos requisitos de conectar grupo (aceite e plano). Com a instância
desconectada SHALL devolver o QR Code como data URL de imagem PNG/JPEG em base64 e nada mais; valor em outro formato
SHALL ser tratado como resposta inesperada. Com a instância conectada SHALL devolver `connected: true` e o número do bot,
sem pedir QR. Em aparelho que exige Passkey SHALL devolver `passkeyRequired: true` e SHALL NOT repassar o desafio.

#### Scenario: QR com esquema perigoso

- **WHEN** a Z-API devolve `javascript:...` como valor do QR Code
- **THEN** o gateway responde resposta inesperada e nenhum QR chega ao navegador

#### Scenario: Instância já conectada

- **WHEN** a instância está pareada
- **THEN** a resposta é `{connected: true, botPhone}` e `qr-code/image` não é chamado
