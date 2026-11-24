## ADDED Requirements

### Requirement: Conexão de WhatsApp em envio assistido
O usuário SHALL poder cadastrar uma conexão de WhatsApp em envio assistido informando apenas um rótulo, sem
credencial. O publicador dessa conexão SHALL NOT fazer chamada a nenhuma API externa.

#### Scenario: Cadastro só com rótulo
- **WHEN** o usuário cria uma conexão de WhatsApp em envio assistido com o rótulo "Grupo Ofertas Tech" e nenhuma credencial
- **THEN** a conexão é criada ativa e pertence só a ele

### Requirement: Destino assistido nunca vira enviado sem confirmação
Ao disparar um post, um destino de WhatsApp em envio assistido SHALL ir para o estado assistido, e não para enviado.
A API SHALL expor, para esse destino, o texto final e o link `https://wa.me/?text=` com o texto codificado em URL.

#### Scenario: Disparo gera mensagem pronta
- **WHEN** um post com um destino de WhatsApp em envio assistido é disparado
- **THEN** o destino fica assistido, nenhum publicador externo é chamado, e o detalhe do post traz o texto final com o link rastreável do destino e o link `wa.me` correspondente

#### Scenario: Texto com emoji, quebra de linha e "&"
- **WHEN** o texto final contém um emoji, uma quebra de linha e o caractere `&`
- **THEN** o link `wa.me` traz o emoji em UTF-8 codificado, a quebra de linha como `%0A` e o `&` como `%26`

#### Scenario: Post misto fica aguardando
- **WHEN** um post com um destino de Telegram e um destino assistido é disparado e o Telegram publica com sucesso
- **THEN** o destino de Telegram fica enviado, o destino assistido fica assistido e o post fica assistido, não enviado

### Requirement: Confirmação de envio pelo dono
O dono SHALL poder confirmar o envio de um destino assistido, que passa a enviado com a data da confirmação. A
confirmação SHALL ser atômica e SHALL NOT revelar a existência de posts de outros usuários.

#### Scenario: Confirmação fecha o post
- **WHEN** o dono confirma o envio do único destino assistido de um post cujos outros destinos estão enviados
- **THEN** o destino e o post ficam enviados

#### Scenario: Confirmação de post de outro usuário
- **WHEN** um usuário tenta confirmar um destino de um post que não é dele
- **THEN** a API responde 404 e nada muda

#### Scenario: Confirmação repetida
- **WHEN** o dono confirma um destino que já está enviado
- **THEN** a API responde 409 e nada muda

### Requirement: Nenhuma automação não oficial do WhatsApp
O projeto SHALL NOT depender de biblioteca ou serviço que automatize o WhatsApp Web ou uma sessão pessoal do WhatsApp.

#### Scenario: Revisão de dependências
- **WHEN** o `package.json` de qualquer pacote é revisado
- **THEN** não há dependência como whatsapp-web.js, Baileys, venom-bot, WPPConnect, WAHA ou cliente do Whapi
