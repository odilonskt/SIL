# Spec Delta

## Purpose

A listagem pública do catálogo nunca devolve mais itens por requisição do que um teto fixo e nunca falha com 500 por
parâmetro de paginação malformado.

## ADDED Requirements

### Requirement: Paginação de `GET /products` é validada e tem teto
`GET /products` SHALL validar `page` (inteiro, mínimo 1, padrão 1) e `limit` (inteiro de 1 a 50, padrão 10) por DTO de query com `class-validator`, SHALL responder 400 para valor fora dessas regras e SHALL NOT repassar ao banco um `limit` acima de 50 nem um valor não numérico.

#### Scenario: Limite acima do teto
- **WHEN** `GET /products?limit=100000000` é chamado
- **THEN** a resposta é 400 e `prisma.product.findMany` não é chamado

#### Scenario: Limite no teto
- **WHEN** `GET /products?limit=50` é chamado
- **THEN** a resposta é 200 e `findMany` recebe `take: 50`

#### Scenario: Página não numérica
- **WHEN** `GET /products?page=abc` é chamado
- **THEN** a resposta é 400 (não 500) e `findMany` não é chamado

#### Scenario: Página ou limite zero ou negativo
- **WHEN** `GET /products?page=0` ou `GET /products?limit=-5` é chamado
- **THEN** a resposta é 400

#### Scenario: Sem parâmetros
- **WHEN** `GET /products` é chamado sem query
- **THEN** a resposta é 200 com `meta.page = 1` e `meta.limit = 10`

#### Scenario: Filtros continuam funcionando
- **WHEN** `GET /products?page=2&limit=10&category=<uuid>&search=abc` é chamado
- **THEN** a resposta é 200 e `findMany` recebe `skip: 10`, `take: 10` e o filtro de categoria e de busca, sempre com `status: 'APPROVED'`

### Requirement: Os clientes internos respeitam o teto
Todo componente do frontend que chama `GET /products` SHALL pedir no máximo `limit: 50`.

#### Scenario: Nenhum pedido acima do teto
- **WHEN** se busca em `packages/frontend/src` por `"/products"` com `limit` maior que 50
- **THEN** não há ocorrência (`affiliate-links-list.tsx`, `automation-wizard.tsx` e `feedback-list.tsx` usam `limit: 50`)

### Requirement: A rota de API por chave mantém seu comportamento
`GET /public-api/products` SHALL continuar limitando por clamp (padrão 10, teto 50, valores inválidos viram o padrão em vez de 400), sem mudança de contrato.

#### Scenario: Limite alto na API por chave
- **WHEN** `GET /public-api/products?limit=1000` é chamado com chave válida
- **THEN** a resposta é 200 e o serviço recebe `limit = 50`
