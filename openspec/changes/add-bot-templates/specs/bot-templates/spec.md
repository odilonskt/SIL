## ADDED Requirements

### Requirement: O cliente só vê os bots que a conta e o plano liberam

O sistema SHALL listar em `GET /bots/templates` apenas bots com `isActive`, cujo `ownerUserId` seja nulo ou o do
usuário, e cujo `minTier` seja menor ou igual ao tier do plano dele. Pedir por id um bot de outro cliente, inativo ou de
tier acima SHALL responder 404.

#### Scenario: Bot personalizado de outro cliente

- **WHEN** o usuário B pede `GET /bots/templates/:id` de um bot com `ownerUserId` do usuário A
- **THEN** a resposta é 404 e o corpo não indica que o bot existe

#### Scenario: Bot acima do plano

- **WHEN** um usuário do plano `STARTER` pede um bot com `minTier = PRO`
- **THEN** a resposta é 404 e ele não aparece na listagem

### Requirement: Só o ADMIN gerencia modelos de bot

Rotas `/admin/bot-templates` SHALL exigir o papel `ADMIN`; qualquer outro papel SHALL receber 403 sem alteração. Um
modelo SHALL NOT aceitar `intervalMinutes` menor que 5.

#### Scenario: Usuário comum tenta criar

- **WHEN** um usuário sem papel `ADMIN` chama `POST /admin/bot-templates`
- **THEN** a resposta é 403 e nada é gravado

### Requirement: Ativar um bot cria uma campanha normal, dentro do plano

`POST /bots/templates/:id/activate` SHALL, em uma transação, copiar o texto para um `ContentTemplate` do usuário e criar
uma `Campaign` `DRAFT` com `botTemplateId`, conexão do próprio usuário e os produtos `APPROVED` das categorias do bot
(no máximo 200). SHALL responder 403 sem criar nada quando a assinatura não está ativa, quando os bots ativos do
usuário já são `Plan.maxActiveBots`, ou quando a plataforma da conexão não está em `enabledPlatforms` do plano nem em
`platforms` do bot. Conexão de outro usuário SHALL responder 404.

#### Scenario: Teto de bots atingido

- **WHEN** o usuário tem `maxActiveBots` campanhas de bot em `ACTIVE` ou `DRAFT` e ativa mais um
- **THEN** a resposta é 403 e nenhum `ContentTemplate` nem `Campaign` é criado

#### Scenario: Conexão de outro usuário

- **WHEN** `connectionId` pertence a outro usuário
- **THEN** a resposta é 404 e nada é criado

#### Scenario: Plano sem bots

- **WHEN** o plano tem `maxActiveBots = 0`
- **THEN** a resposta é 403

### Requirement: O cliente só aperta o modelo, nunca afrouxa

Os valores enviados na ativação SHALL ser aceitos só se forem mais restritivos que o modelo: `intervalMinutes`,
`minDiscountPercent`, `minRating` e `minPrice` maiores ou iguais aos do modelo, e `maxPrice` menor ou igual. Valor mais
frouxo SHALL responder 400 sem criar nada.

#### Scenario: Intervalo menor que o do modelo

- **WHEN** o modelo tem `intervalMinutes = 60` e o cliente envia `30`
- **THEN** a resposta é 400

### Requirement: Limite de plano e anti-banimento pausam o bot, não o derrubam

Quando um envio de campanha com `botTemplateId` é adiado pelo teto diário da Z-API, pelo silêncio noturno ou pelo teto
mensal de publicações, a campanha SHALL continuar `ACTIVE`, SHALL NOT virar `FAILED` e o motivo SHALL ficar registrado.
Os limites existentes da Z-API SHALL NOT ser alterados por esta change.

#### Scenario: Teto diário atingido

- **WHEN** o usuário já usou `maxZapiSendsPerDay` envios no dia
- **THEN** o envio é adiado, a campanha segue `ACTIVE` e nenhuma chamada ao Omni é feita

### Requirement: O admin filtra a lista de modelos

`GET /admin/bot-templates` SHALL aceitar `kind` (`generic` ou `custom`), `isActive` e `minTier`, aplicados na consulta ao
banco; valor inválido SHALL resultar em 400. Cada item SHALL trazer `owner` com apenas `id` e `name`, ou `null` sem dono.

#### Scenario: Só os personalizados ativos

- **WHEN** o ADMIN chama `GET /admin/bot-templates?kind=custom&isActive=true`
- **THEN** só voltam modelos com dono e ativos, e o dono não expõe e-mail

### Requirement: O cliente vê a análise de cada bot que ativou

`GET /analytics/bots` e `GET /analytics/bots/:id` SHALL aceitar `period` (`weekly` ou `monthly`) e devolver, por bot com
campanha do usuário logado, `campaigns`, `sent`, `clicks` (sem robôs), `clicksPerSent` (nulo com 0 envios) e até 3
`topProducts`. O escopo SHALL vir do JWT; bot sem campanha do usuário SHALL responder 404.

#### Scenario: Bot de outro usuário

- **WHEN** o usuário chama `GET /analytics/bots/:id` com um bot em que não tem campanha
- **THEN** a resposta é 404, igual à de um id inexistente
