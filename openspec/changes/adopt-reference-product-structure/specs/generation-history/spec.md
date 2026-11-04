## ADDED Requirements

### Requirement: Histórico de gerações do próprio usuário
`GET /content/generations` SHALL devolver, paginado e do mais novo ao mais antigo, apenas as gerações de IA do usuário autenticado (`where: { userId }`), com `id`, `createdAt`, `cached` e dados mínimos do produto (`id`, título). O endpoint SHALL NOT armazenar nem devolver o texto gerado e SHALL NOT aceitar `userId` do cliente.

#### Scenario: Isolamento entre usuários
- **WHEN** o usuário A chama o endpoint e existem gerações do usuário B
- **THEN** a resposta contém só as de A

#### Scenario: Paginação validada
- **WHEN** a chamada traz `page=abc` ou `limit=1000`
- **THEN** a API responde 400 (DTO com validação), sem 500

#### Scenario: Autenticação obrigatória
- **WHEN** a chamada não tem sessão
- **THEN** a resposta é 401

### Requirement: Tela de histórico
O frontend SHALL listar o histórico no grupo Divulgar, com estado de carga, vazio e erro com nova tentativa.

#### Scenario: Estados da tela
- **WHEN** a API responde lista vazia, erro ou itens
- **THEN** a tela mostra respectivamente mensagem de vazio, alerta com botão "Tentar de novo", ou a lista
