# Spec Delta

## ADDED Requirements

### Requirement: Todo provider registrado é coberto pelo contrato
Cada classe de provider listada em `MARKETPLACE_PROVIDER_CLASSES` SHALL ser exercitada por um spec de contrato parametrizado, sem que seja preciso escrever um teste novo por provider. Cada provider SHALL ter uma fixture declarando sua categoria (tag na URL, credencial do usuário numa API oficial, conta da plataforma ou geração indisponível) e uma URL de produto válida; um provider sem fixture SHALL fazer o spec falhar.

#### Scenario: Provider novo sem fixture
- **WHEN** uma nova classe é adicionada a `MARKETPLACE_PROVIDER_CLASSES` sem entrada no arquivo de fixtures
- **THEN** o spec de contrato falha apontando o nome da classe sem fixture

#### Scenario: Provider novo com fixture
- **WHEN** uma nova classe é adicionada à lista e uma linha de fixture é registrada para ela
- **THEN** o spec de contrato passa a executar todas as verificações do contrato sobre ela, sem outro teste novo

#### Scenario: Fixture órfã
- **WHEN** o arquivo de fixtures contém uma entrada de um provider que não está na lista
- **THEN** o spec de contrato falha apontando a entrada sem provider

### Requirement: URL de outro domínio é rejeitada
Todo provider, exceto `AwinGenericProvider` (que aceita qualquer loja aprovada na conta Awin do usuário), SHALL recusar com `BadRequestException` uma URL cujo host não pertence ao marketplace, em `generateAffiliateLink` e, nos providers que consultam o produto, em `validateProductUrl`, e SHALL fazê-lo antes de qualquer chamada de rede. Um provider cuja `validateProductUrl` não é implementada (`NotImplementedException`) SHALL NOT devolver dados de produto para nenhuma URL.

#### Scenario: Domínio totalmente diferente
- **WHEN** `generateAffiliateLink` recebe `https://dominio-invalido.example/produto/1`
- **THEN** lança `BadRequestException` e nenhuma chamada de rede é feita

#### Scenario: Domínio que apenas imita o do marketplace
- **WHEN** `generateAffiliateLink` recebe uma URL como `https://<dominio-do-marketplace>.dominio-invalido.example/` ou `https://dominio-invalido.example/?u=<dominio-do-marketplace>`
- **THEN** lança `BadRequestException`

#### Scenario: String que não é URL
- **WHEN** `generateAffiliateLink` recebe um texto que não é uma URL válida
- **THEN** lança `BadRequestException`

#### Scenario: Consulta de produto com URL de outro domínio
- **WHEN** `validateProductUrl` recebe uma URL de outro domínio
- **THEN** lança `BadRequestException` ou `NotImplementedException`, nunca devolve `ProductData`, e nenhuma chamada de rede é feita

#### Scenario: Awin genérica aceita qualquer loja
- **WHEN** `AwinGenericProvider.generateAffiliateLink` recebe uma URL de uma loja arbitrária com credencial Awin completa
- **THEN** a URL é repassada à API da Awin, que decide se o `advertiserId` vale para ela

### Requirement: O link gerado preserva o produto e carrega o identificador do usuário
Nos providers de **tag na URL**, o link devolvido SHALL manter host, caminho e parâmetros originais do produto e incluir a tag do usuário como parâmetro oficial. Nos de **credencial/tag do usuário numa API oficial**, a URL do produto e o identificador do usuário SHALL seguir na chamada à API, e o link devolvido SHALL ser o da resposta dela.

#### Scenario: Tag na URL preserva o produto
- **WHEN** Amazon ou Mercado Livre geram o link para um produto com a tag `afiliado-123`
- **THEN** a URL devolvida tem o mesmo host e caminho da original, mantém os demais parâmetros e contém `afiliado-123` no parâmetro oficial do marketplace

#### Scenario: Credencial do usuário vai à API oficial
- **WHEN** um provider Awin gera o link com uma credencial `{apiToken, publisherId, advertiserId}` e a API (dublê de `fetch`) responde com uma URL
- **THEN** a chamada vai ao endpoint oficial da Awin com o `publisherId` do usuário no caminho, o `advertiserId` e a URL original do produto no corpo, e o resultado é a URL da resposta

### Requirement: Providers sem tag do usuário ou sem geração de link são explícitos
Nos providers de **conta da plataforma** (Shopee e Rakuten), o link SHALL vir da API com as credenciais da plataforma e a tag do usuário SHALL NOT ser usada. Nos de **geração indisponível** (Etsy e eBay), `generateAffiliateLink` SHALL recusar com `BadRequestException` explícita, sem fabricar um parâmetro de rastreio.

#### Scenario: Conta da plataforma ignora a tag do usuário
- **WHEN** Shopee ou Rakuten geram o link com uma `affiliateTag` qualquer
- **THEN** a `affiliateTag` não aparece na URL devolvida nem na chamada à API

#### Scenario: Geração indisponível é explícita
- **WHEN** Etsy ou eBay recebem uma URL válida do próprio domínio em `generateAffiliateLink`
- **THEN** lançam `BadRequestException` informando que a geração não está disponível, e nada é devolvido como se fosse link de afiliado

#### Scenario: Credencial da plataforma ausente
- **WHEN** um provider de conta da plataforma ou de API assinada (AliExpress, Shopee, JD Union, Rakuten) é chamado sem as variáveis de ambiente necessárias
- **THEN** lança `InternalServerErrorException` dizendo qual variável falta, sem chamar a rede

### Requirement: Credenciais nunca aparecem no link nem em logs
Nenhum provider SHALL incluir segredos (token de API, app secret, credencial Awin) na URL devolvida, em mensagens de exceção ou em saída de `Logger` e `console`. O token de API SHALL trafegar apenas em cabeçalho de autorização ou em parâmetro assinado, nunca no resultado.

#### Scenario: Token Awin fora do resultado
- **WHEN** um provider Awin gera o link com um `apiToken` conhecido pelo teste
- **THEN** o `generatedUrl` devolvido não contém o `apiToken` e o token só aparece no cabeçalho `Authorization` da chamada

#### Scenario: Credencial inválida não é ecoada
- **WHEN** um provider Awin recebe uma credencial incompleta ou que não é JSON
- **THEN** a exceção não contém o texto da credencial recebida

#### Scenario: Nenhuma saída de log com segredo
- **WHEN** qualquer provider executa `generateAffiliateLink` ou `validateProductUrl`, com sucesso ou com erro, usando segredos conhecidos pelo teste
- **THEN** nenhuma chamada a `Logger` ou `console` contém esses segredos

### Requirement: Integração só por API ou link oficial
Nenhum provider SHALL buscar a página do produto para extrair dados (scraping). Toda requisição HTTP feita por um provider SHALL ir a um host da API oficial do marketplace ou da rede de afiliados declarada na fixture, e, quando não há API oficial utilizável, o provider SHALL recusar de forma explícita (`NotImplementedException` ou `BadRequestException`) em vez de contornar a limitação.

#### Scenario: Hosts de rede permitidos
- **WHEN** o spec executa cada provider com `fetch` substituído por um dublê
- **THEN** toda chamada registrada vai para um host da lista de hosts oficiais da fixture daquele provider (por exemplo `api.awin.com`, `api.mercadolibre.com`, `api-sg.aliexpress.com`) e nunca para o domínio da loja

#### Scenario: Sem API oficial
- **WHEN** `validateProductUrl` é chamada num provider cuja rede não expõe consulta de produto
- **THEN** lança `NotImplementedException` com mensagem que explica a limitação, sem requisição de rede
