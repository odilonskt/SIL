## ADDED Requirements

### Requirement: Conjunto fechado de variáveis documentado
`ContentTemplate.body` SHALL aceitar apenas as variáveis `{nome}`, `{preco}`, `{preco_original}`, `{desconto}`,
`{link}`, `{cupom}`, `{validade}`, `{marketplace}`, em sintaxe de chave simples. Nenhuma outra variável, incluindo a
sintaxe antiga de chave dupla (`{{productName}}` etc.), SHALL ser aceita em templates novos ou atualizados.

#### Scenario: Template com variável inexistente é recusado ao salvar
- **WHEN** um usuário cria ou atualiza um `ContentTemplate` com `{variavel_inexistente}` no `body`
- **THEN** a resposta é 400 com mensagem que lista as 8 variáveis válidas, e nenhum registro é criado/alterado

#### Scenario: Template com variáveis válidas é aceito
- **WHEN** um usuário salva um template usando só variáveis do conjunto fechado
- **THEN** o template é salvo normalmente

### Requirement: Variável sem valor remove a linha inteira
Ao renderizar, uma variável do conjunto fechado sem valor resolvido para o produto/contexto (ex.: `{desconto}` sem
desconto verificado, `{cupom}`/`{validade}` sem cupom válido) SHALL remover a linha inteira do texto que contém o
placeholder, nunca substituir por string vazia nem por "0%" ou equivalente.

#### Scenario: `{desconto}` sem desconto verificado
- **WHEN** o template tem uma linha com `{desconto}` e o produto não tem desconto verificado
- **THEN** o texto renderizado não contém essa linha nem está vazia nela (a linha some, as demais permanecem)

#### Scenario: Linha com múltiplas variáveis, uma sem valor
- **WHEN** uma linha usa `{preco}` (com valor) e `{cupom}` (sem valor) juntos
- **THEN** a linha inteira é removida, mesmo tendo uma variável com valor

### Requirement: Assinatura por canal (`ChannelSignature`)
O sistema SHALL permitir uma `ChannelSignature` opcional por usuário, amarrada a uma `SocialConnection` específica ou
a uma `platform` inteira, com teto de caracteres configurável, acrescentada ao fim do texto renderizado. O corpo da
assinatura SHALL NOT conter `{link}`, `{preco}`, `{preco_original}` nem `{desconto}`.

#### Scenario: Assinatura com link de afiliado é recusada ao salvar
- **WHEN** um usuário salva uma `ChannelSignature` cujo texto contém `{link}`
- **THEN** a resposta é 400 e nada é salvo

#### Scenario: Assinatura com variável de preço é recusada
- **WHEN** o texto da assinatura contém `{preco}`, `{preco_original}` ou `{desconto}`
- **THEN** a resposta é 400 e nada é salvo

#### Scenario: Assinatura de conexão específica tem prioridade sobre a de plataforma
- **WHEN** o usuário tem assinatura cadastrada para a `platform` TELEGRAM e também para uma `connectionId` específica dessa plataforma, e a prévia/publicação usa essa `connectionId`
- **THEN** o texto final usa a assinatura da `connectionId`, não a da `platform`

### Requirement: Prévia por canal sem truncamento silencioso
`POST /content-templates/preview` SHALL renderizar um template com um produto real do usuário ou um produto de
exemplo, para um canal informado, e SHALL devolver o texto final, o contador de caracteres e uma lista de avisos
(limite do canal excedido, `{link}` ausente). O texto SHALL NOT ser truncado silenciosamente em nenhum caso.

#### Scenario: Texto dentro do limite
- **WHEN** a prévia é pedida para um template e canal cujo texto renderizado fica dentro do limite de caracteres
- **THEN** a resposta tem o texto completo, `charCount` correto e `warnings` vazio

#### Scenario: Texto acima do limite do canal
- **WHEN** o texto renderizado excede o limite de caracteres do canal pedido
- **THEN** a resposta devolve o texto **completo** (não truncado) e um aviso informando o excesso

#### Scenario: Produto de exemplo quando nenhum é informado
- **WHEN** a prévia é pedida sem `productId`
- **THEN** o sistema usa um produto de exemplo fixo para renderizar, sem erro

### Requirement: Link obrigatório em canal de venda
Um `ContentTemplate` sem `{link}` no `body` SHALL ser recusado ao ser usado (prévia ou campanha) para qualquer canal
(`SocialPlatform`), já que todo canal deste produto é canal de venda.

#### Scenario: Template sem `{link}` é recusado
- **WHEN** um template sem `{link}` no `body` é usado numa prévia ou numa campanha para qualquer canal
- **THEN** a resposta é 400/a execução é recusada, informando que falta `{link}`

### Requirement: Limites de plano via `PlanAccessService`
A quantidade de `ContentTemplate` e de `ChannelSignature` por usuário SHALL ser limitada pelo plano, verificada via
métodos novos em `PlanAccessService` — nenhuma query ad hoc a `Plan`/`Subscription` nos services de `content`.

#### Scenario: Limite de templates do plano atingido
- **WHEN** um usuário no limite de templates do seu plano tenta criar mais um
- **THEN** a resposta é 403 informando o limite do plano, e nenhum template novo é criado

#### Scenario: Limite de assinaturas do plano atingido
- **WHEN** um usuário no limite de assinaturas do seu plano tenta criar mais uma
- **THEN** a resposta é 403, e nenhuma assinatura nova é criada

### Requirement: Campos de texto livre com `@MaxLength`
Todo campo de texto livre dos DTOs de `ContentTemplate` e `ChannelSignature` (`name`, `body`, texto da assinatura)
SHALL ter `@MaxLength` declarado.

#### Scenario: Corpo de template acima do limite é recusado
- **WHEN** um `body` maior que o `@MaxLength` declarado é enviado
- **THEN** a resposta é 400 e nada é salvo

### Requirement: Escopo por usuário
Toda leitura, atualização, remoção e uso de `ContentTemplate` e `ChannelSignature` SHALL ser restrito a
`where: { userId }`.

#### Scenario: Template de outro usuário na prévia
- **WHEN** um usuário pede prévia ou uso de um `templateId` que pertence a outro usuário
- **THEN** a resposta é 404

#### Scenario: Template de outro usuário no CRUD
- **WHEN** um usuário tenta atualizar, remover ou buscar um `ContentTemplate` de outro usuário pelo `id`
- **THEN** a resposta é 404

### Requirement: Escape de canal depois da substituição
A função de renderização SHALL devolver texto puro, sem aplicar escape de canal embutido; o escape (`#72`) SHALL ser
aplicado pelo publisher de cada canal, depois da substituição de variáveis.

#### Scenario: Valor de produto com caracteres especiais
- **WHEN** o nome do produto contém `<`, `*` ou `@everyone` e o template usa `{nome}`
- **THEN** o texto renderizado pela função de template contém o valor sem escape, e o texto final enviado ao Discord e ao Telegram sai escapado por cada publisher (spec dedicada ao publisher, não a este render)
