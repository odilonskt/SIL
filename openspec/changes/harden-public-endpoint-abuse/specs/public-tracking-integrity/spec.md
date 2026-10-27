# Spec Delta

## Purpose

Visualizações de produto e cliques em link de afiliado só são registrados para um alvo válido, não se repetem por IP
dentro de uma janela curta e não guardam dado pessoal indefinidamente.

## ADDED Requirements

### Requirement: Visualização só é registrada para produto existente e aprovado
`ProductsService.findOne` SHALL conferir que o produto existe e está `APPROVED` antes de gravar qualquer `ProductViewLog`, e SHALL responder 404 sem gravar quando não existir ou não estiver aprovado.

#### Scenario: Produto inexistente
- **WHEN** `GET /products/<uuid inexistente>` é chamado
- **THEN** a resposta é 404 (não 500 por violação de chave estrangeira) e `productViewLog.create` não é chamado

#### Scenario: Produto pendente ou rejeitado
- **WHEN** `GET /products/<id>` é chamado para um produto com status `PENDING` ou `REJECTED`
- **THEN** a resposta é 404 e `productViewLog.create` não é chamado

#### Scenario: Produto aprovado
- **WHEN** `GET /products/<id>` é chamado para um produto `APPROVED`, com `ip` ou `userAgent`
- **THEN** a resposta é 200 e exatamente um `ProductViewLog` é gravado com `productId`, `ip` e `userAgent`

### Requirement: A mesma pessoa não infla visualizações dentro da janela
Visualizações do mesmo produto vindas do mesmo IP SHALL gerar no máximo um `ProductViewLog` por janela de 30 minutos, usando reserva atômica no Redis (`SET NX EX`) com a chave baseada em hash do IP. A resposta SHALL ser a mesma (200 com o produto) tenha o registro sido gravado ou não.

#### Scenario: Repetição na janela
- **WHEN** o mesmo IP chama `GET /products/<id>` três vezes em sequência
- **THEN** as três respostas são 200 e `productViewLog.create` é chamado uma vez

#### Scenario: IP diferente
- **WHEN** dois IPs distintos chamam `GET /products/<id>`
- **THEN** `productViewLog.create` é chamado duas vezes

#### Scenario: Redis indisponível
- **WHEN** o Redis falha ao reservar a chave
- **THEN** a resposta continua 200 (falha aberta), o registro é gravado e um aviso é logado sem o IP

### Requirement: Cliques em link de afiliado não se repetem por IP na janela
`AffiliateLinksService.registerClickAndGetTarget` SHALL conferir que o link existe antes de gravar (404 sem gravar), SHALL gravar no máximo um `AffiliateLinkClick` por link e IP em 10 minutos e SHALL sempre devolver o destino para o redirecionamento 302 quando o link existe, tenha o clique sido gravado ou não.

#### Scenario: Link inexistente
- **WHEN** `GET /r/<id inexistente>` é chamado
- **THEN** a resposta é 404 e `affiliateLinkClick.create` não é chamado

#### Scenario: Repetição na janela
- **WHEN** o mesmo IP chama `GET /r/<id>` cinco vezes em sequência
- **THEN** as cinco respostas são 302 para `generatedUrl` e `affiliateLinkClick.create` é chamado uma vez

#### Scenario: IP diferente
- **WHEN** dois IPs distintos chamam `GET /r/<id>`
- **THEN** `affiliateLinkClick.create` é chamado duas vezes

#### Scenario: Redis indisponível
- **WHEN** o Redis falha ao reservar a chave
- **THEN** a resposta continua 302, o clique é gravado e um aviso é logado sem o IP

### Requirement: Reserva de dedupe no Redis
Deve existir um `RedisService` compartilhado (`shared/redis`) com `claimOnce(key, ttlSeconds)` que devolve `true` quando a chave foi reservada agora e `false` quando já existia, e que devolve `true` (falha aberta) quando o Redis erra, sem lançar exceção. As chaves SHALL usar `:` como separador e SHALL NOT conter o IP em texto puro.

#### Scenario: Primeira e segunda reserva
- **WHEN** `claimOnce('dedupe:product-view:<id>:<hash>', 1800)` é chamado duas vezes seguidas
- **THEN** a primeira devolve `true`, a segunda `false`, e o TTL da chave é 1800 s

#### Scenario: Erro do Redis
- **WHEN** o cliente Redis rejeita o comando
- **THEN** `claimOnce` devolve `true` e não propaga o erro

### Requirement: Retenção de dado pessoal nos logs de view e clique
Um job diário SHALL anular `ip` e `userAgent` de `ProductViewLog` e `AffiliateLinkClick` com `createdAt` anterior a `ANALYTICS_LOG_RETENTION_DAYS` dias (inteiro de 1 a 3650, padrão 90, declarado em `config/env.schema.ts`), SHALL NOT apagar linhas (os totais de analytics não mudam) e SHALL ser idempotente.

#### Scenario: Registros antigos anonimizados
- **WHEN** o job roda com retenção de 90 dias e existem registros de 91 e de 10 dias
- **THEN** o de 91 dias tem `ip = null` e `userAgent = null`, o de 10 dias não muda e `count()` das duas tabelas é o mesmo de antes

#### Scenario: Reexecução
- **WHEN** o job roda duas vezes seguidas
- **THEN** o segundo resultado altera 0 linhas

#### Scenario: Env inválida
- **WHEN** `ANALYTICS_LOG_RETENTION_DAYS` é `0`, `-1` ou `abc`
- **THEN** `validateEnv` lança erro citando a variável
