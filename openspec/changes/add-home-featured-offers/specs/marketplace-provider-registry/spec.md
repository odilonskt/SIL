## ADDED Requirements

### Requirement: Provider do Mercado Livre autentica com token de app
`MercadoLivreProvider.validateProductUrl` e `fetchDescription` SHALL enviar `Authorization: Bearer <token de app>` quando houver credenciais, obtendo o token por `MercadoLivreTokenService`. Resposta 401/403 mesmo com token SHALL virar erro claro, sem repassar o corpo da resposta do marketplace. Sem credenciais, o comportamento atual (sem `Authorization`) SHALL ser mantido.

#### Scenario: Consulta de item com Bearer
- **WHEN** `validateProductUrl` consulta um item e há token
- **THEN** a chamada a `api.mercadolibre.com/items/{id}` leva o cabeçalho `Authorization: Bearer <token>`

#### Scenario: Descrição com Bearer
- **WHEN** `fetchDescription` consulta `/items/{id}/description` e há token
- **THEN** a chamada leva o mesmo cabeçalho

#### Scenario: 403 com token
- **WHEN** o Mercado Livre responde 403 mesmo com Bearer
- **THEN** o provider lança erro claro sem incluir o corpo da resposta

#### Scenario: Preview volta a funcionar
- **WHEN** `POST marketplace/preview` recebe uma URL válida do Mercado Livre e o token está disponível
- **THEN** a resposta traz título e preço do item

### Requirement: Fontes de oferta destacada são plugáveis
Registrar uma nova fonte de ofertas destacadas SHALL ser possível adicionando uma implementação de `FeaturedOfferSource`, sem modificar fontes nem o agregador já existentes.

#### Scenario: Fonte adicional
- **WHEN** uma terceira implementação de `FeaturedOfferSource` é registrada
- **THEN** o teste do agregador mostra suas ofertas na mescla e o comportamento das duas fontes anteriores permanece igual
