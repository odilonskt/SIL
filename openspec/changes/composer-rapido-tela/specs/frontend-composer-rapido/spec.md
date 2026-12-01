## ADDED Requirements

### Requirement: Gerar a prévia a partir de uma URL
A rota `/compose` SHALL permitir colar a URL do produto, escolher um template e um destino (uma lista de canais OU canais avulsos) e chamar `POST /sales-posts/compose` uma única vez por envio, sem enviar preço no corpo. A tela SHALL mostrar o produto devolvido (título, imagem https, preço e preço original só quando a API os informar), o link de afiliado curto, os avisos gerais e uma prévia por canal com o texto, a contagem de caracteres e os avisos do canal. Nenhum número ou texto de prévia SHALL ser inventado pela tela.

#### Scenario: URL válida e lista escolhida
- **WHEN** o usuário informa uma URL, escolhe template e lista e aciona "Gerar prévia"
- **THEN** a API é chamada com `{ productUrl, templateId, channelListId }`, o botão fica desabilitado durante o envio e a prévia de cada canal aparece com seu rótulo, texto e contagem

#### Scenario: Canais avulsos
- **WHEN** o usuário escolhe "Canais avulsos" e marca dois canais ativos
- **THEN** a API é chamada com `targetIds` contendo os dois ids e sem `channelListId`

#### Scenario: Aviso de limite do canal
- **WHEN** uma prévia vem com `warnings` não vazio
- **THEN** o aviso aparece junto à prévia do canal, em texto (não só cor) e anunciado a leitores de tela

#### Scenario: Sem preço oficial
- **WHEN** `product.price` vem nulo
- **THEN** a tela não mostra preço algum (sem "R$ 0" nem valor digitado)

#### Scenario: Falta destino ou URL
- **WHEN** o usuário aciona "Gerar prévia" sem URL ou sem destino
- **THEN** nenhuma chamada é feita e a mensagem de campo obrigatório aparece associada ao campo (`aria-invalid`, `aria-describedby`)

### Requirement: Erros do composer são legíveis
A tela SHALL traduzir as falhas do compose sem expor detalhes internos: 400 mostra a mensagem do servidor (loja não suportada, URL não https), 404 informa que um canal ou lista não existe mais, 403 mostra a mensagem do servidor com link para `/precos`, e qualquer outro erro mostra um texto genérico com botão de tentar novamente. Os erros SHALL ser anunciados (`role="alert"`).

#### Scenario: Loja não suportada
- **WHEN** a API responde 400 com mensagem
- **THEN** a mensagem aparece em um alerta e nenhuma prévia é mostrada

#### Scenario: Teto do plano
- **WHEN** a API responde 403
- **THEN** o alerta mostra a mensagem e um link "Ver planos" para `/precos`

#### Scenario: Canal inexistente
- **WHEN** a API responde 404
- **THEN** o alerta informa que um canal ou lista não foi encontrado e sugere atualizar a seleção

### Requirement: Rascunho explícito e publicação desabilitada até o #208
Cada prévia gerada SHALL ser apresentada como rascunho já salvo, com link para `/automations`. Os botões "Publicar agora" e "Agendar" SHALL existir desabilitados, com o rótulo "em breve" e uma explicação textual, e SHALL NOT chamar nenhuma rota de publicação ou aprovação.

#### Scenario: Prévia gerada
- **WHEN** a prévia é exibida
- **THEN** um texto informa que o rascunho foi salvo e não foi publicado, e os dois botões estão `disabled` com "em breve"

### Requirement: Listas de canais sem sair da tela
A tela SHALL carregar `GET /channel-lists` e permitir, em um diálogo acessível, criar uma lista (`POST /channel-lists`), renomear (`PATCH /channel-lists/:id`), remover com confirmação (`DELETE /channel-lists/:id`) e adicionar ou remover canais (`POST /channel-lists/:id/items`, `DELETE /channel-lists/:id/items/:connectionId`). A API SHALL ser a única fonte da lista; 403 (teto do plano) mostra a mensagem com link para `/precos` e 409 mostra que o nome já existe.

#### Scenario: Criar lista
- **WHEN** o usuário digita um nome e confirma
- **THEN** a lista aparece no seletor de destino e a criação é anunciada

#### Scenario: Nome repetido
- **WHEN** a API responde 409
- **THEN** o campo de nome mostra o erro associado e a lista não duplica

#### Scenario: Canal inativo na lista
- **WHEN** um item da lista tem `isActive` falso
- **THEN** ele aparece marcado como inativo, e a tela explica que canais inativos ficam de fora do envio

### Requirement: Estados de carregamento, vazio e erro
Enquanto os dados iniciais (templates, canais, listas) carregam, a tela SHALL mostrar esqueletos e anunciar o carregamento em `LiveRegion`. Se o carregamento falhar, SHALL mostrar `LoadError` com "Tentar novamente". Sem canais conectados, SHALL mostrar um estado vazio com link para `/automations`; sem templates, SHALL orientar a criar um em `/automations`.

#### Scenario: Falha ao carregar
- **WHEN** qualquer uma das três listas falha
- **THEN** `LoadError` aparece e o botão de tentar novamente recarrega os dados

#### Scenario: Sem canais
- **WHEN** não há conexões sociais
- **THEN** o estado vazio explica o próximo passo e o botão "Gerar prévia" fica desabilitado

### Requirement: Acessibilidade, tema e idiomas
Todos os textos SHALL vir de `messages/*.json` (namespace `Composer`, mesmas chaves nos 7 idiomas), cores SHALL usar os tokens semânticos do Tailwind, controles SHALL ser operáveis por teclado com foco visível, alvos de toque seguem `pointer-coarse`, e o layout SHALL caber em 360 px sem rolagem horizontal. O menu lateral SHALL ter o item "Compor" apontando para `/compose`.

#### Scenario: Paridade de idiomas
- **WHEN** o teste de mensagens roda
- **THEN** `Composer` tem as mesmas chaves em pt, en, es, ja, ko, zh e ar

#### Scenario: Menu
- **WHEN** a sidebar é renderizada
- **THEN** existe o link "Compor" para `/compose`
