# Spec Delta

## Purpose

Define o servidor MCP local que permite ao afiliado consultar, pelo seu assistente de IA, o catálogo, seus links e suas métricas, usando a própria chave de API e sem nenhuma capacidade de escrita.

## ADDED Requirements

### Requirement: Servidor local por stdio configurado por ambiente
O servidor SHALL ser executado como processo local com transporte stdio e SHALL ler a chave de API e a URL base da API exclusivamente de variáveis de ambiente. Se qualquer uma faltar ou for inválida, o servidor SHALL encerrar na inicialização com mensagem clara em stderr, sem iniciar o protocolo.

#### Scenario: Configuração completa
- **WHEN** o servidor é iniciado com a chave e a URL base definidas
- **THEN** ele responde ao protocolo MCP e lista suas ferramentas

#### Scenario: Chave ausente
- **WHEN** o servidor é iniciado sem a chave de API
- **THEN** ele encerra com código de saída diferente de zero e uma mensagem em stderr que diz qual variável falta

#### Scenario: URL base inválida
- **WHEN** a URL base não é uma URL http(s) válida
- **THEN** ele encerra na inicialização com mensagem em stderr, sem fazer nenhuma requisição

### Requirement: Saída do protocolo é preservada e a chave nunca é exposta
O servidor SHALL escrever no stdout apenas mensagens do protocolo MCP; logs e diagnósticos SHALL ir para stderr. O valor da chave de API SHALL NOT aparecer em stdout, stderr, mensagens de erro nem em resultados de ferramentas.

#### Scenario: Erro de autenticação na API
- **WHEN** a API responde 401 porque a chave foi revogada
- **THEN** a ferramenta retorna um erro legível que orienta a gerar uma nova chave, sem incluir o valor da chave

#### Scenario: Log de diagnóstico
- **WHEN** o servidor registra uma falha de rede ou de resposta
- **THEN** o registro vai para stderr, nunca para stdout, e não contém a chave

### Requirement: Ferramentas expostas são somente leitura
O servidor SHALL expor exatamente as ferramentas de leitura: listar produtos, detalhar produto, listar links de afiliado, visão geral de métricas, cliques por marketplace, produtos mais clicados e desempenho por link. Cada ferramenta SHALL ser declarada como somente leitura. O servidor SHALL NOT expor nenhuma ferramenta que crie, altere, remova, aprove ou publique algo.

#### Scenario: Lista de ferramentas
- **WHEN** o cliente MCP lista as ferramentas
- **THEN** são retornadas as sete ferramentas de leitura, cada uma marcada como somente leitura e com descrição e parâmetros documentados

#### Scenario: Ferramenta inexistente de escrita
- **WHEN** o cliente tenta chamar uma ferramenta de criação, aprovação ou publicação
- **THEN** o servidor responde que a ferramenta não existe

### Requirement: Parâmetros são validados antes de qualquer requisição
O servidor SHALL validar os parâmetros de cada ferramenta (tipos, limites de página, identificadores) antes de chamar a API, e SHALL rejeitar parâmetro inválido com erro de validação, sem fazer a requisição.

#### Scenario: Limite de página acima do máximo
- **WHEN** o cliente pede uma página maior que o máximo permitido
- **THEN** a chamada é rejeitada com erro de validação e nenhuma requisição é feita

#### Scenario: Identificador malformado
- **WHEN** o cliente chama o detalhe de produto com um id que não tem o formato esperado
- **THEN** a chamada é rejeitada com erro de validação e nenhuma requisição é feita

### Requirement: Respostas têm tamanho limitado e informam truncamento
O servidor SHALL limitar a quantidade de itens retornada por ferramenta de lista e SHALL indicar no resultado, de forma explícita, quando houver mais itens do que os retornados e qual é o total.

#### Scenario: Mais links do que o limite
- **WHEN** o dono tem mais links do que o limite da ferramenta
- **THEN** o resultado traz só os primeiros itens, o total real e a indicação de que foi truncado

#### Scenario: Menos itens do que o limite
- **WHEN** o total de itens cabe no limite
- **THEN** o resultado traz todos os itens e indica que não houve truncamento

### Requirement: Falhas da API viram erros de ferramenta compreensíveis
O servidor SHALL converter falhas da API em erros de ferramenta com mensagem em português e SHALL NOT encerrar o processo por uma falha de requisição. Deve distinguir pelo menos: chave inválida (401), plano ou cota sem acesso (403), limite de requisições (429), recurso não encontrado (404), e indisponibilidade ou timeout.

#### Scenario: Cota esgotada
- **WHEN** a API responde 403 por cota mensal esgotada
- **THEN** a ferramenta retorna erro que informa o limite do plano e o processo continua em execução

#### Scenario: Limite por minuto
- **WHEN** a API responde 429
- **THEN** a ferramenta retorna erro que pede para tentar novamente em instantes, sem repetir a requisição automaticamente

#### Scenario: API indisponível
- **WHEN** a API não responde dentro do tempo limite ou a conexão falha
- **THEN** a ferramenta retorna erro de indisponibilidade e o servidor segue atendendo novas chamadas
