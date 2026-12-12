## ADDED Requirements

### Requirement: Salvar arte como modelo

`POST /canvas/designs/:id/save-as-template` SHALL criar um modelo (`isTemplate = true`) do próprio usuário, sem contar no
limite de artes, e `GET /canvas/templates?format=` SHALL listar só os modelos dele (BR-CANV-009, 011).

#### Scenario: Modelo não conta no limite

- **WHEN** o usuário está no limite de artes e salva um modelo
- **THEN** a resposta é 201 e a contagem de artes não muda

#### Scenario: Modelo de outro usuário

- **WHEN** B lista ou usa o modelo de A
- **THEN** o modelo não aparece na lista e `use` responde 404

### Requirement: Usar modelo cria arte com dados reais

`POST /canvas/templates/:id/use` com `productId` SHALL criar uma arte (conta no limite) com `{{titulo}}`, `{{preco}}` e
`{{loja}}` preenchidas pela função pura `resolveTemplateVariables` só com dados reais do produto do usuário; variável
desconhecida SHALL permanecer como texto e o modelo SHALL NOT ser alterado (BR-CANV-005; distinto das variáveis `{x}`
de BR-CONT-004).

#### Scenario: Preenchimento

- **WHEN** o texto é "{{titulo}} por {{preco}} na {{loja}}" e o produto tem título, preço e loja
- **THEN** a arte traz esses valores e o modelo continua com as variáveis

#### Scenario: Variável desconhecida

- **WHEN** o texto contém `{{desconto}}`
- **THEN** o texto permanece `{{desconto}}`

#### Scenario: Produto sem preço

- **WHEN** o produto não tem preço
- **THEN** `{{preco}}` não é preenchida com valor inventado (permanece como texto)

#### Scenario: Limite de plano

- **WHEN** o usuário está no limite de artes e usa um modelo
- **THEN** a resposta é 403

#### Scenario: Produto de outro usuário

- **WHEN** `productId` é de outro usuário
- **THEN** a resposta é 404
