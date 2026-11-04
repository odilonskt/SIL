## ADDED Requirements

### Requirement: Temu resolve para provider Awin
O sistema SHALL resolver o marketplace `TEMU` para exatamente um provider que gera link de afiliado pela API oficial da Awin e só aceita URLs do domínio do Temu.

#### Scenario: Enum e registro
- **WHEN** o backend inicializa após a migration
- **THEN** o enum `Marketplace` contém `TEMU`, `MARKETPLACE_PROVIDER_CLASSES` contém um único `TemuProvider` e a inicialização não falha por conflito de registro

#### Scenario: URL válida do Temu
- **WHEN** `generateAffiliateLink` recebe uma URL em `temu.com` (ou subdomínio) e a credencial Awin do usuário
- **THEN** o `AwinLinkBuilderService` é chamado e o link devolvido pela Awin é retornado

#### Scenario: Host inválido ou de outro domínio
- **WHEN** a URL é de outro domínio, imita o domínio (ex.: `temu.com.evil.test`) ou não é uma URL
- **THEN** a operação é recusada com `BadRequestException` e nenhuma chamada de rede é feita

#### Scenario: Sem consulta de produto
- **WHEN** `validateProductUrl` é chamado para `TEMU`
- **THEN** lança `NotImplementedException`, sem scraping

### Requirement: Tag do Temu é isolada por usuário
O sistema SHALL escopar o `MarketplaceTag` de `TEMU` ao usuário autenticado, sem aceitar `userId` do cliente.

#### Scenario: Usuário B não lê nem usa a tag do usuário A
- **WHEN** o usuário A salva tag para `TEMU` e o usuário B lista ou gera link
- **THEN** B não vê a tag de A e a geração de B usa apenas a tag de B, ou recusa se B não tiver

### Requirement: Temu só gera link em produção após o portão Awin
O sistema SHALL liberar a geração de link do Temu em produção somente depois de confirmado em conta Awin real que o Temu BR está aprovado, que o Link Builder aceita o anunciante e que os termos permitem a postagem automática; caso contrário SHALL recusar com mensagem de limitação.

#### Scenario: Portão falha
- **WHEN** o portão não é confirmado e o usuário pede link do Temu
- **THEN** a resposta é uma recusa explícita de limitação, sem scraping, orientando a usar `AWIN_OUTRAS`

#### Scenario: Portão registrado
- **WHEN** o portão passa
- **THEN** a evidência (data, resultado do Link Builder, termos lidos) está registrada em `tasks.md` antes de liberar o frontend

### Requirement: Textos do Temu não prometem comissão nem envio em massa
A interface SHALL exibir o Temu apenas com nome e ícone genérico `Store`, sem comissão, selo "oficial" ou promessa de envio em massa, nos 7 idiomas.

#### Scenario: Chaves de idioma
- **WHEN** o teste de lojas roda
- **THEN** `Integrations.stores.temu` existe em `ar`, `en`, `es`, `ja`, `ko`, `pt` e `zh`, sem percentuais nem a palavra "oficial"
