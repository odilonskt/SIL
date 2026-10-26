# marketplace-provider-registry Specification

## Purpose

Define como o sistema resolve, a partir de um marketplace identificado, qual integração oficial usar para gerar um link de afiliado, de forma que adicionar um novo marketplace não exija alterar uma classe central já existente.

## Requirements

### Requirement: Resolução de provider por marketplace
Dado um marketplace suportado, o sistema SHALL resolver exatamente um provider de integração capaz de gerar link de afiliado e validar URL de produto para aquele marketplace.

#### Scenario: Marketplace com integração implementada
- **WHEN** o sistema recebe uma solicitação de geração de link para um marketplace com provider implementado
- **THEN** o provider correspondente é usado para gerar o link

#### Scenario: Marketplace sem integração oficial disponível
- **WHEN** o sistema recebe uma solicitação de geração de link para um marketplace que não possui API oficial de afiliados documentada
- **THEN** o sistema recusa a operação de forma explícita, sem recorrer a scraping ou bypass, e informa que o marketplace não está implementado

### Requirement: Adicionar um marketplace não exige alterar um ponto central existente
Registrar um novo provider de marketplace SHALL ser possível adicionando uma nova implementação da interface de provider, sem modificar o código de resolução já existente para os marketplaces anteriores.

#### Scenario: Novo marketplace é adicionado
- **WHEN** um novo provider é implementado e registrado para um marketplace ainda não suportado
- **THEN** o sistema passa a resolver esse marketplace para o novo provider, e o comportamento de resolução dos marketplaces já existentes permanece inalterado

### Requirement: Um marketplace nunca resolve para mais de um provider
O sistema SHALL garantir, no momento de inicialização, que cada marketplace suportado está associado a exatamente um provider — nunca zero (quando deveria haver um) nem mais de um.

#### Scenario: Conflito de registro é detectado cedo
- **WHEN** dois providers tentam se registrar para o mesmo marketplace
- **THEN** o sistema falha na inicialização com um erro claro, em vez de silenciosamente usar um dos dois em produção
