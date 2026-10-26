# Spec Delta

## Purpose

Define a leitura, por chave de API, do catálogo aprovado e dos links e métricas do dono da chave, para que integrações externas (inclusive o servidor MCP) consultem esses dados sem sessão de usuário e sem poder alterá-los.

## ADDED Requirements

### Requirement: Rotas de leitura exigem chave de API válida
Toda rota da superfície pública de leitura SHALL exigir uma chave de API enviada no header `X-API-Key`, e SHALL recusar a chave enviada por query string. Chave ausente, inexistente, revogada ou expirada SHALL resultar em 401 com a mesma mensagem para os três últimos casos.

#### Scenario: Chave válida
- **WHEN** uma requisição chega com uma chave ativa, não expirada, de uma conta com plano que inclui API
- **THEN** a rota responde com os dados solicitados

#### Scenario: Chave ausente
- **WHEN** uma requisição chega sem o header `X-API-Key`
- **THEN** a resposta é 401 e nenhum dado é retornado

#### Scenario: Chave na query string
- **WHEN** uma requisição envia a chave em `api_key` ou `apiKey` na query string
- **THEN** a resposta é 401 e a chave não é aceita nem se também vier no header

#### Scenario: Chave revogada, expirada ou inexistente
- **WHEN** uma requisição chega com uma chave revogada, expirada ou que não existe
- **THEN** a resposta é 401 com a mesma mensagem nos três casos, sem revelar qual deles ocorreu

### Requirement: Plano e cota da chave são respeitados
Uma rota pública de leitura SHALL recusar a requisição quando a assinatura da conta não estiver ativa ou o plano não incluir API (403), e quando a cota mensal de requisições do plano já tiver sido consumida (403). Cada requisição atendida ou recusada depois da autenticação SHALL ser registrada no log de uso da chave.

#### Scenario: Plano sem acesso à API
- **WHEN** a chave é válida mas o plano da conta não inclui API ou a assinatura não está ativa
- **THEN** a resposta é 403 e nenhum dado é retornado

#### Scenario: Cota mensal esgotada
- **WHEN** a chave já atingiu o limite mensal de requisições do plano
- **THEN** a resposta é 403 e nenhum dado é retornado

#### Scenario: Limite por minuto por chave
- **WHEN** a mesma chave excede o limite de requisições por minuto, ainda que a partir de IPs diferentes
- **THEN** as requisições excedentes recebem 429

#### Scenario: Limite por minuto por IP
- **WHEN** requisições de chaves diferentes saem do mesmo IP e, somadas, excedem o limite por minuto
- **THEN** as excedentes também recebem 429, porque o mesmo limite também é contado por IP nessas rotas

### Requirement: A superfície pública de leitura é somente GET
A superfície pública acessível por chave de API definida por esta capability SHALL aceitar apenas leitura. Nenhuma dessas rotas SHALL criar, alterar ou remover dados de negócio; o único registro gerado é o log de uso da chave.

#### Scenario: Leitura de produto não conta visualização
- **WHEN** uma integração lê o detalhe de um produto por chave de API
- **THEN** nenhuma visualização de produto é registrada

#### Scenario: Método de escrita
- **WHEN** uma integração envia POST, PUT, PATCH ou DELETE para uma rota pública de leitura
- **THEN** a rota não existe para esse método e nenhum dado é alterado

### Requirement: Catálogo expõe só produtos aprovados
A listagem e o detalhe de produtos pela API pública SHALL retornar apenas produtos aprovados. Produto pendente, rejeitado ou arquivado SHALL ser tratado como inexistente. A listagem SHALL ser paginada, aceitar filtro por categoria e busca textual, e limitar o tamanho da página.

#### Scenario: Lista aprovados
- **WHEN** a integração lista produtos
- **THEN** só produtos aprovados são retornados, com metadados de total e paginação

#### Scenario: Produto não aprovado
- **WHEN** a integração pede o detalhe de um produto pendente, rejeitado ou arquivado, ou de um id inexistente
- **THEN** a resposta é 404

#### Scenario: Página acima do limite
- **WHEN** a integração pede uma página maior que o máximo permitido
- **THEN** o tamanho é limitado ao máximo e a resposta informa o tamanho efetivo

#### Scenario: Detalhe enxuto
- **WHEN** a integração lê o detalhe de um produto
- **THEN** a resposta traz os dados do produto e contadores, sem a lista de feedbacks nem dados pessoais de seus autores

### Requirement: Links e métricas são escopados ao dono da chave
As rotas públicas de links de afiliado e de métricas (visão geral, cliques por marketplace, produtos mais clicados, desempenho por link) SHALL retornar somente dados do usuário dono da chave, derivado da própria chave e nunca de um parâmetro enviado pelo cliente.

#### Scenario: Lista só links do dono
- **WHEN** a integração lista links de afiliado
- **THEN** só links do dono da chave são retornados, cada um com sua URL curta rastreável

#### Scenario: Métricas só do dono
- **WHEN** a integração consulta qualquer rota de métricas
- **THEN** os números consideram apenas os links do dono da chave

#### Scenario: Id ou usuário enviado pelo cliente
- **WHEN** a integração envia um identificador de usuário na query ou no corpo
- **THEN** o valor é ignorado e os dados continuam sendo os do dono da chave

#### Scenario: Dono sem dados
- **WHEN** o dono da chave ainda não gerou links
- **THEN** as rotas respondem com listas vazias e totais zerados, não com erro
