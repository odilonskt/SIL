# Spec Delta

## Purpose

Define o contrato público do health check (`/status`) e das inscrições de aviso de incidentes.

## ADDED Requirements

### Requirement: O health check reporta o estado real e é público
`GET /status` SHALL ser público, isento dos dois throttlers (`default` e `api-key`), e SHALL responder 200 com `status: "ok"` quando banco e Redis estão no ar, ou 503 com `status: "degraded"` quando algum está fora, nunca lançando exceção por falha de dependência.

#### Scenario: Tudo no ar
- **WHEN** o banco responde e o Redis responde ao ping
- **THEN** o relatório traz `status: "ok"` e `services` com `api`, `database` e `redis` iguais a `"up"`, e o controller responde 200

#### Scenario: Banco fora
- **WHEN** a consulta ao banco falha
- **THEN** o relatório traz `database: "down"`, `status: "degraded"` e o controller responde 503

#### Scenario: Redis fora
- **WHEN** a conexão com o Redis falha ou excede o tempo
- **THEN** o relatório traz `redis: "down"`, `status: "degraded"` e a conexão efêmera é encerrada

#### Scenario: Metadados da rota
- **WHEN** se inspeciona `GET /status`
- **THEN** está marcada como `@Public()` e com `@SkipThrottle` para os dois throttlers

### Requirement: Cancelar inscrição exige token e só afeta o inscrito dono dele
`GET /status/unsubscribe` SHALL recusar a requisição sem `token` com 400, e SHALL apagar somente o inscrito cujo `unsubscribeToken` é igual ao informado.

#### Scenario: Sem token
- **WHEN** `unsubscribe` recebe `undefined` ou texto vazio
- **THEN** lança `BadRequestException` e nenhuma remoção é feita (evita um `where` vazio que apagaria todos)

#### Scenario: Token válido
- **WHEN** `unsubscribe` recebe um token existente
- **THEN** `deleteMany` é chamado com `where: { unsubscribeToken: <token> }`

### Requirement: Rotas administrativas de status exigem ADMIN
Notificar inscritos, criar incidente e resolver incidente SHALL exigir papel `ADMIN`; assinar, cancelar e listar incidentes SHALL ser públicos.

#### Scenario: Metadados de papel
- **WHEN** se inspeciona o controller de status
- **THEN** `notify`, `createIncident` e `resolveIncident` exigem `ADMIN`, e `subscribe`, `unsubscribe` e `incidents` (GET) são `@Public()`

#### Scenario: Aviso em lotes e auditado
- **WHEN** `notifySubscribers` é chamado pelo admin
- **THEN** a auditoria `STATUS_UPDATE_NOTIFIED` é gravada antes do envio, cada inscrito recebe um e-mail com seu próprio link de cancelamento e a resposta traz a contagem `notified`
