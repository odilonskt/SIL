## ADDED Requirements

### Requirement: Update do Telegram já visto não é processado de novo
`TelegramBotService.handleUpdate` SHALL registrar o `update_id` em Redis com `SET tg:update:<update_id> 1 NX EX 86400` antes de processar, e SHALL descartar sem efeito um update cujo `update_id` já esteja registrado. Se o Redis falhar, o update SHALL ser processado e o erro SHALL ser logado.

#### Scenario: Reentrega do mesmo update
- **WHEN** `handleUpdate` recebe duas vezes o mesmo update (mesmo `update_id`, texto `/gerarlink AMAZON https://...`)
- **THEN** `affiliateLinks.create` e `telegram.sendMessage` são chamados uma única vez

#### Scenario: Updates diferentes
- **WHEN** `handleUpdate` recebe updates com `update_id` 10 e 11
- **THEN** os dois são processados

#### Scenario: Redis fora do ar
- **WHEN** o `SET NX` lança erro
- **THEN** o update é processado normalmente e o logger recebe um aviso sem o texto da mensagem

### Requirement: Interação do Discord com timestamp velho é recusada
`DiscordSignatureVerifier.verify` SHALL retornar `false` quando `X-Signature-Timestamp` não for um inteiro em segundos Unix ou diferir do relógio do servidor em mais de 300 segundos (para o passado ou para o futuro), mesmo com assinatura Ed25519 válida. A verificação da assinatura continua sendo feita sobre `timestamp + corpo bruto`.

#### Scenario: Assinatura válida e timestamp atual
- **WHEN** `verify` recebe uma assinatura válida cujo timestamp é o instante atual
- **THEN** retorna `true`

#### Scenario: Assinatura válida mas replay de 10 minutos
- **WHEN** `verify` recebe uma assinatura válida cujo timestamp tem 10 minutos
- **THEN** retorna `false`

#### Scenario: Timestamp no futuro
- **WHEN** `verify` recebe uma assinatura válida cujo timestamp está 10 minutos à frente
- **THEN** retorna `false`

#### Scenario: Timestamp não numérico
- **WHEN** `verify` recebe `timestamp = "abc"` com qualquer assinatura
- **THEN** retorna `false` sem lançar exceção

#### Scenario: Corpo alterado continua recusado
- **WHEN** o corpo foi alterado depois de assinado, com timestamp atual
- **THEN** retorna `false`
