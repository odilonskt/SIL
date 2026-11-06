## ADDED Requirements

### Requirement: O callback nunca responde 500 por entrada ausente
`GET /automation/tiktok/callback` SHALL redirecionar para `?tiktok=invalid_state` quando `code` ou `state` estiverem
ausentes, antes de qualquer chamada a `verifyState`/`exchangeCode` — nunca deixar uma exceção não tratada chegar ao
chamador.

#### Scenario: state ausente
- **WHEN** `GET /automation/tiktok/callback?code=abc` (sem `state`)
- **THEN** a resposta é um redirect para `.../automations?tiktok=invalid_state`, nunca 500

#### Scenario: code ausente
- **WHEN** `GET /automation/tiktok/callback?state=<state-valido>` (sem `code`)
- **THEN** a resposta é um redirect para `.../automations?tiktok=invalid_state`, nunca uma chamada a `exchangeCode`
  com `"undefined"` como código

#### Scenario: Os dois ausentes
- **WHEN** `GET /automation/tiktok/callback` sem `code` nem `state`
- **THEN** a resposta é um redirect para `.../automations?tiktok=invalid_state`, nunca 500

### Requirement: signState e verifyState são verificáveis
`signState`/`verifyState` SHALL ter cobertura de teste para: `state` válido devolve o `userId` embutido; `state`
adulterado (assinatura não bate com o payload) devolve inválido; `state` expirado (além de `STATE_TTL_MS`) devolve
inválido; `state` com nonce já usado devolve inválido.

#### Scenario: state válido
- **WHEN** `verifyState` recebe um `state` recém-assinado por `signState(userId)`
- **THEN** devolve o mesmo `userId`

#### Scenario: state adulterado
- **WHEN** `verifyState` recebe um `state` cujo payload foi alterado sem reassinar
- **THEN** devolve inválido (nulo), sem lançar

#### Scenario: state expirado
- **WHEN** `verifyState` recebe um `state` assinado há mais de `STATE_TTL_MS`
- **THEN** devolve inválido

### Requirement: O state é de uso único
`verifyState` SHALL reivindicar o `nonce` embutido no `state` via `RedisService.claimOnce` antes de considerar o
`state` válido; um `nonce` já reivindicado SHALL tornar o `state` inválido, mesmo com assinatura e prazo corretos.

#### Scenario: Reuso do mesmo state é recusado
- **WHEN** o mesmo `state` (mesmo `nonce`) é usado em duas chamadas de callback, a segunda dentro do prazo de
  validade
- **THEN** a primeira chamada é aceita e a segunda é tratada como `state` inválido (redirect
  `?tiktok=invalid_state`)

#### Scenario: Redis fora não derruba o callback
- **WHEN** `RedisService.claimOnce` lança/falha (Redis indisponível)
- **THEN** o callback não quebra com 500 — a verificação de uso único degrada (mesmo comportamento documentado de
  `claimOnce`), e o restante da validação (assinatura, prazo) continua valendo

### Requirement: Falha no callback é logada sem vazar segredo
O `catch` de `handleCallback` SHALL logar a ocorrência de falha (classe/tipo do erro) sem incluir o `code` recebido
nem qualquer token/credencial na mensagem logada.

#### Scenario: Troca de código falha
- **WHEN** `exchangeCode` lança (TikTok Shop recusa o código)
- **THEN** uma linha de log é gravada para essa falha, e nenhuma linha logada contém o `code` recebido nem o
  conteúdo de `tokens`

### Requirement: Token expirado tenta renovar antes de falhar
Quando `listEligibleProducts` ou `generateProductLink` receberem uma resposta de autenticação expirada/inválida do
TikTok Shop, o serviço SHALL tentar uma única renovação via o endpoint de refresh e regravar a credencial cifrada
(`updateOwned`) antes de repetir a chamada original; se a renovação falhar, SHALL devolver um erro claro pedindo
para reconectar o TikTok Shop, nunca repetir indefinidamente.

#### Scenario: Token expirado renova com sucesso
- **WHEN** a chamada ao TikTok Shop devolve erro de autenticação e a chamada de refresh (mockada) sucede
- **THEN** a credencial é regravada cifrada com o novo `accessToken`, e a chamada original é repetida uma vez

#### Scenario: Refresh também falha
- **WHEN** a chamada de refresh (mockada) também falha
- **THEN** o método devolve um erro claro pedindo para reconectar, sem repetir a tentativa indefinidamente

### Requirement: Conexão TikTok Shop nunca é aceita como alvo de post ou campanha
`SalesPostsService.create` e `CampaignsService.create` SHALL devolver 400 quando alguma conexão alvo (`connectionId`/
`connectionIds`) tiver `platform: 'TIKTOK_SHOP'` — o publisher dessa plataforma sempre falha para broadcast, então a
recusa acontece na criação, não só na publicação.

#### Scenario: Post manual com conexão TikTok Shop
- **WHEN** `POST /automation/posts` inclui um `connectionIds` cuja conexão é `TIKTOK_SHOP`
- **THEN** a API devolve 400 e nenhum `SalesPost` é criado

#### Scenario: Campanha com conexão TikTok Shop
- **WHEN** `POST /campaigns` tem `connectionId` apontando para uma conexão `TIKTOK_SHOP`
- **THEN** a API devolve 400 e nenhuma `Campaign` é criada
