## ADDED Requirements

### Requirement: Só produto elegível é publicado por campanha
A execução de uma campanha SHALL escolher a oferta apenas entre produtos que, nesta ordem, estejam aprovados e
dentro dos filtros da campanha, tenham cupom válido quando o template usa variáveis de cupom, tenham link de
afiliado do próprio dono da campanha e não tenham sido publicados por esta campanha dentro da janela de repetição.
Entre os elegíveis, SHALL vencer o de maior score.

#### Scenario: Rodízio entre três produtos elegíveis
- **WHEN** uma campanha com três produtos elegíveis e janela de 24 h roda três vezes seguidas
- **THEN** cada execução publica um produto diferente, do maior score para o menor

#### Scenario: Produto volta depois da janela
- **WHEN** o único produto elegível foi publicado pela campanha há mais horas do que a janela de repetição
- **THEN** a execução publica esse produto de novo

#### Scenario: Post com falha não bloqueia o produto
- **WHEN** o último post da campanha para um produto, dentro da janela, terminou com falha
- **THEN** o produto continua elegível

#### Scenario: Rascunho rejeitado bloqueia o produto
- **WHEN** o dono rejeitou, dentro da janela, o rascunho que a campanha gerou para um produto
- **THEN** o produto não é escolhido de novo até a janela vencer

### Requirement: Nunca publicar sem link do dono
A execução SHALL descartar produto sem link de afiliado do dono da campanha e SHALL NOT usar link de outro usuário. A
mensagem gerada SHALL sempre conter um link rastreável.

#### Scenario: Produto sem link do dono é descartado
- **WHEN** o produto de maior score não tem link do dono, mas outro produto elegível tem
- **THEN** a execução publica o outro produto, com o link rastreável dele

#### Scenario: Link de outro usuário não conta
- **WHEN** o único link de afiliado de um produto pertence a outro usuário
- **THEN** o produto é tratado como sem link para a campanha do dono

### Requirement: Execução sem produto elegível termina como pulada
Quando nenhum produto passa pelo funil, a execução SHALL terminar como pulada, com o motivo da etapa que esvaziou
(`NO_PRODUCT_MATCH`, `NO_VALID_COUPON`, `NO_LINK` ou `ALL_RECENTLY_POSTED`). Ela SHALL NOT criar post de venda, chamar
o publicador do canal nem consumir cota de publicação, e SHALL NOT ser tratada como falha do job.

#### Scenario: Todos os produtos dentro da janela
- **WHEN** todos os produtos elegíveis foram publicados pela campanha dentro da janela
- **THEN** a execução devolve `SKIPPED` com motivo `ALL_RECENTLY_POSTED`, sem criar post e sem chamar o publicador

#### Scenario: Nenhum produto com link
- **WHEN** nenhum produto aprovado e dentro dos filtros tem link do dono
- **THEN** a execução devolve `SKIPPED` com motivo `NO_LINK`

#### Scenario: Filtros não deixam nenhum produto
- **WHEN** nenhum produto aprovado atende aos filtros de preço, desconto ou nota
- **THEN** a execução devolve `SKIPPED` com motivo `NO_PRODUCT_MATCH`, em vez de erro

#### Scenario: Job agendado pulado não é retentado
- **WHEN** o job agendado de uma campanha termina com execução pulada
- **THEN** o job fica concluído, com o motivo no valor de retorno, e não é retentado

### Requirement: Janela de repetição configurável por campanha
Cada campanha SHALL ter uma janela de repetição em horas, com padrão de 24 e valores inteiros de 1 a 720, definida
na criação ou na edição.

#### Scenario: Campanha criada sem informar a janela
- **WHEN** o dono cria uma campanha sem informar a janela de repetição
- **THEN** a campanha fica com janela de 24 horas

#### Scenario: Janela fora do intervalo
- **WHEN** o dono cria ou edita uma campanha com janela de 0 ou de 721 horas
- **THEN** a API responde 400 e a campanha não é gravada nem alterada
