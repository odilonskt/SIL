## ADDED Requirements

### Requirement: O Omni Z-API só é usado depois do aceite explícito do termo de risco

O sistema SHALL recusar com 403 `POST /zapi/instance/pairing` e `POST /zapi/connections` para quem não tem `ZapiConsent`,
e `ZapiSendService` SHALL NOT chamar o Omni para quem não o tem. `POST /zapi/consent` SHALL exigir `acceptRisks === true`
e registrar a versão dos termos e uma linha de auditoria.

#### Scenario: Sem aceite

- **WHEN** um usuário sem `ZapiConsent` tenta conectar um grupo
- **THEN** a resposta é 403 e nenhuma chamada ao Omni é feita

#### Scenario: Aceite recusado

- **WHEN** `POST /zapi/consent` chega com `acceptRisks` diferente de `true`
- **THEN** a resposta é 400 e nada é gravado

### Requirement: Só se conecta e só se publica em grupo com a declaração de bot admin e só-admin-fala

Como o Omni Z-API não permite verificar admin nem configuração do grupo, o cliente SHALL declarar `botIsAdmin` e
`adminOnlyMessages` ambos `true` para conectar (senão 422 com os motivos, sem falar com o Omni nem gravar), a data da
declaração SHALL ficar em `adminDeclaredAt` na credencial, e o publisher SHALL recusar credencial sem ela. Só o valor
booleano `true` vale.

#### Scenario: Declaração incompleta

- **WHEN** `adminOnlyMessages` é `false`
- **THEN** a conexão responde 422 com `GROUP_NOT_ADMIN_ONLY_DECLARED`, o Omni não é chamado e nada é gravado

#### Scenario: Credencial sem declaração

- **WHEN** o dispatch entrega ao publisher uma credencial sem `adminDeclaredAt`
- **THEN** o resultado é "credencial inválida" e nada é enviado

### Requirement: As rotas da Z-API são exclusivas e não vazam credencial

Toda conexão `WHATSAPP_ZAPI` SHALL ser criada por `POST /zapi/connections`; `POST /automation/connections` com essa
plataforma SHALL responder 400. A Secret Key SHALL ser gravada cifrada e nenhuma rota SHALL devolvê-la.

#### Scenario: Caminho genérico

- **WHEN** alguém cria uma conexão `WHATSAPP_ZAPI` por `/automation/connections`
- **THEN** a resposta é 400 apontando `POST /zapi/connections` e nada é gravado

### Requirement: Só canal de WhatsApp por QR Code

O pareamento e a conexão SHALL recusar com 400 canal cujo `type` não seja `Z_API_WHATSAPP`, e canal desconectado SHALL
responder com a orientação de escanear o QR Code.

#### Scenario: Canal da API oficial

- **WHEN** o canal informado é `META_WHATSAPP`
- **THEN** a resposta é 400 e nada é gravado

### Requirement: Limites anti-banimento em todo envio

`ZapiSendService` SHALL aplicar, nesta ordem e sem consumir cota em recusa: aceite, silêncio 22h-7h (Brasília), teto
diário do plano, aquecimento de número novo, teto por hora e intervalo mínimo com variação aleatória. Sem Redis, SHALL NOT
enviar. Só intervalo mínimo e guarda indisponível SHALL ser transitórios (`retryable`).

#### Scenario: Teto diário do plano

- **WHEN** o usuário já fez `maxZapiSendsPerDay` envios no dia (Brasília)
- **THEN** o envio falha com mensagem fixa, sem retry, e o Omni não recebe a mensagem

#### Scenario: Redis fora do ar

- **WHEN** a guarda não consegue executar o script de reserva
- **THEN** o envio não acontece e o resultado é `retryable`

#### Scenario: Plano sem o recurso

- **WHEN** `maxZapiSendsPerDay` do plano é 0
- **THEN** conectar responde 403 e publicar falha sem enviar

### Requirement: Pareamento do número por QR Code, sem gravar a Secret Key

`POST /zapi/instance/pairing` SHALL exigir os mesmos requisitos de conectar grupo (aceite e plano). Com o canal
desconectado SHALL devolver o QR Code como data URL de imagem PNG/JPEG em base64 e nada mais; valor em outro formato SHALL
ser tratado como resposta inesperada. Com o canal conectado SHALL devolver `connected: true` e o número, sem pedir QR.

#### Scenario: QR com esquema perigoso

- **WHEN** o Omni devolve `javascript:...` como valor do QR Code
- **THEN** o gateway responde resposta inesperada e nenhum QR chega ao navegador

#### Scenario: Canal já conectado

- **WHEN** o canal está pareado
- **THEN** a resposta é `{connected: true, botPhone}` e `zapi/qr-code/image` não é chamado
