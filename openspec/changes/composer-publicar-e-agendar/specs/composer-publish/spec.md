## ADDED Requirements

### Requirement: Modo de publicação no compose
`POST /sales-posts/compose` SHALL aceitar `mode` em `draft` (padrão), `publish` ou `schedule`. `schedule` exige
`scheduledAt` (ISO 8601) entre agora + 1 minuto e agora + 30 dias; `scheduledAt` fora de `schedule` é 400. `publish` e
`schedule` SHALL criar o `SalesPost` e seus alvos diretamente como `SCHEDULED` (nunca como `DRAFT`), gravar `scheduledAt`
em `schedule`, e enfileirar o dispatch existente. Tudo SHALL ser escopado por `userId`; destino de outro usuário,
inexistente ou inativo SHALL responder 404.

#### Scenario: Publicar agora
- **WHEN** o usuário envia `mode: 'publish'` com `Idempotency-Key` e destinos válidos
- **THEN** existe um `SalesPost` `SCHEDULED` com alvos `SCHEDULED`, o dispatch é enfileirado sem atraso e a resposta é 201

#### Scenario: Agendar
- **WHEN** o usuário envia `mode: 'schedule'` com `scheduledAt` daqui a 2 horas
- **THEN** o `SalesPost` guarda `scheduledAt` e o job é enfileirado com atraso igual à diferença até `scheduledAt`

#### Scenario: Agendamento fora da janela
- **WHEN** `scheduledAt` está no passado, a menos de 1 minuto ou a mais de 30 dias, ou falta em `schedule`
- **THEN** a resposta é 400 e nada é criado nem enfileirado

#### Scenario: Destino de outro usuário
- **WHEN** `targetIds` ou `channelListId` pertencem a outro usuário
- **THEN** a resposta é 404, sem chamada externa, sem `SalesPost` e sem job

#### Scenario: Texto acima do limite do canal
- **WHEN** em `publish`/`schedule` o texto de algum alvo excede o limite do canal
- **THEN** a resposta é 400 listando os canais, e nada é criado (em `draft` é só aviso na prévia)

### Requirement: Texto por alvo com assinatura e atribuição
O compose SHALL gravar em `SalesPostTarget.message` o texto final de cada destino: o template renderizado com o link
`?t=<id do alvo>` mais a assinatura do destino. O `dispatch` SHALL publicar `target.message` quando existir e
`salesPost.message` caso contrário. A prévia SHALL ser idêntica ao texto gravado.

#### Scenario: Dois canais, assinaturas diferentes
- **WHEN** o compose tem dois alvos e só um tem assinatura
- **THEN** cada alvo grava o próprio texto, com o próprio `?t=`, e só o primeiro termina com a assinatura

#### Scenario: Dispatch de post antigo
- **WHEN** o `dispatch` processa um alvo com `message` nulo
- **THEN** publica `salesPost.message`, como antes

### Requirement: Idempotência por Idempotency-Key
Em `publish`/`schedule` o header `Idempotency-Key` (8 a 128 caracteres de `A-Za-z0-9_.:-`) SHALL ser obrigatório (400 se
ausente ou inválido). A chave é única por usuário. Repetir a mesma chave com o mesmo corpo SHALL devolver o mesmo post
(200, `replayed: true`) sem criar `SalesPost`, sem chamar o provider e sem enfileirar de novo. A mesma chave com corpo
diferente SHALL ser 422. Chave de outro usuário SHALL ser independente.

#### Scenario: Segunda chamada com a mesma chave
- **WHEN** o mesmo usuário repete o compose com a mesma `Idempotency-Key` e o mesmo corpo
- **THEN** a resposta traz o `salesPost.id` original com `replayed: true`, e `salesPost.create` e `enqueue` não são chamados de novo

#### Scenario: Chave reutilizada com outro corpo
- **WHEN** a mesma chave chega com outro `productUrl`, destino, modo ou horário
- **THEN** a resposta é 422 e nada é criado

#### Scenario: Chave igual de outro usuário
- **WHEN** outro usuário usa a mesma string de chave
- **THEN** é tratada como nova, sem enxergar o post do primeiro

#### Scenario: Job retry-safe
- **WHEN** o dispatch é enfileirado
- **THEN** o `jobId` é `sales-post-dispatch-<salesPostId>`, de modo que enfileirar duas vezes o mesmo post não duplica o job

### Requirement: Dedupe de produto por canal
Antes de publicar ou agendar, o compose SHALL recusar com 409 `DUPLICATE_POST` (listando os canais) quando o mesmo
`affiliateLinkId` já tem `SalesPostTarget` `SCHEDULED` ou `SENT` no mesmo canal dentro de
`COMPOSER_DEDUPE_WINDOW_HOURS`. Com `confirmDuplicate: true` o compose SHALL seguir (cota e cadência continuam valendo).
Rascunho, cancelado e falho não contam.

#### Scenario: Mesmo produto e canal na janela
- **WHEN** o produto foi enviado ao canal 2 horas antes e `confirmDuplicate` não veio
- **THEN** a resposta é 409 `DUPLICATE_POST` com o canal, e nada é criado

#### Scenario: Confirmação explícita
- **WHEN** o cliente reenvia com `confirmDuplicate: true` e nova `Idempotency-Key`
- **THEN** o post é criado normalmente

#### Scenario: Fora da janela ou outro canal
- **WHEN** o envio anterior foi há mais que a janela, ou foi em outro canal
- **THEN** não há conflito de dedupe

### Requirement: Cadência mínima por canal
O compose SHALL recusar com 429 `CADENCE_TOO_SOON` quando algum alvo já tem publicação (`SCHEDULED` ou `SENT`) a menos de
`COMPOSER_MIN_CHANNEL_INTERVAL_MINUTES` do horário pedido (agora, ou `scheduledAt`), antes ou depois dele. A resposta SHALL
trazer `nextAvailableAt`, a próxima janela livre de todos os alvos. Nunca reprograma sozinho e não há override.

#### Scenario: Publicar dentro do intervalo
- **WHEN** o canal recebeu um post há 5 minutos e o intervalo é 15
- **THEN** a resposta é 429 com `nextAvailableAt` 10 minutos à frente e nada é criado

#### Scenario: Agendamento colado em outro agendamento
- **WHEN** já existe agendamento no canal às 10:00 e o pedido é 10:05 com intervalo 15
- **THEN** a resposta é 429 com `nextAvailableAt` = 10:15

#### Scenario: Próxima janela pulando a seguinte
- **WHEN** há agendamentos às 10:00 e 10:15 e o pedido é 10:02
- **THEN** `nextAvailableAt` é 10:30

#### Scenario: Canais independentes
- **WHEN** o conflito é só em outro canal que não está entre os alvos
- **THEN** não há recusa

### Requirement: Cota de publicação atômica e sem rascunho
`PlanAccessService.assertCanPublish` SHALL contar apenas `SalesPost` com `status != DRAFT` no mês e aceitar o cliente da
transação. O compose SHALL checá-la antes de qualquer chamada externa (sem trava, para falhar cedo) e de novo dentro da
transação com a trava por usuário. Estouro SHALL devolver o 403 existente, sem criar `SalesPost`, alvo ou link novo. `approve()`
SHALL chamar `assertCanPublish` (cota consumida ao sair de `DRAFT`). Compose em `draft` não consome cota.

#### Scenario: Cota estourada
- **WHEN** o plano tem limite 10 e o usuário já tem 10 posts não rascunho no mês
- **THEN** a resposta é 403, e `salesPost.create`, `affiliateLink.create` e `enqueue` não foram chamados

#### Scenario: Rascunhos não contam
- **WHEN** o usuário tem 9 publicações e 20 rascunhos num plano de limite 10
- **THEN** o compose em `publish` é aceito

#### Scenario: Duas chamadas simultâneas com a última vaga
- **WHEN** dois compose do mesmo usuário (chaves diferentes) disputam a última vaga da cota
- **THEN** exatamente um cria o post e o outro recebe 403

#### Scenario: Aprovar rascunho respeita a cota
- **WHEN** o usuário aprova um rascunho com a cota já esgotada
- **THEN** a resposta é 403 e o post continua `DRAFT`

### Requirement: Falha ao enfileirar não deixa post órfão
Se o enqueue falhar depois da transação, o compose SHALL remover o `SalesPost` recém-criado (e seus alvos) e responder 503, sem
consumir cota nem deixar a chave de idempotência presa a um post que nunca será enviado.

#### Scenario: Redis indisponível
- **WHEN** `enqueue` lança erro
- **THEN** o `SalesPost` criado é apagado (escopado por `userId` e `status = SCHEDULED`) e a resposta é 503
