## ADDED Requirements

### Requirement: A marca do usuário é configurada por canal na própria ChannelSignature
O sistema SHALL guardar `brandName`, `brandLink` e o rodapé (`body`) na `ChannelSignature` do usuário, com exatamente um alvo (conexão ou plataforma), escopada por `userId`, com "conexão exata vence plataforma" (BR-CONT-008).

#### Scenario: Salvar marca completa
- WHEN o usuário autenticado envia `POST /channel-signatures` com `platform`, `brandName` "Loja da Ana", `brandLink` "https://t.me/lojadaana" e `body` "Ofertas todo dia"
- THEN a resposta é 201 com os três campos e o registro tem o `userId` do chamador

#### Scenario: Marca de outro usuário
- WHEN o usuário A faz `PUT /channel-signatures/:id` com o id de uma assinatura do usuário B
- THEN a resposta é 404 "Assinatura não encontrada" e nada é alterado

#### Scenario: Conexão alheia
- WHEN o usuário envia `connectionId` de uma conexão de outro usuário
- THEN a resposta é 404 "Conexão não encontrada"

#### Scenario: Rota sem login
- WHEN a rota é chamada sem sessão
- THEN a resposta é 401, e o limite de requisições global continua valendo (429 ao excedê-lo)

### Requirement: Nome, link e rodapé são validados e não injetam formatação
O sistema SHALL recusar com 400 e mensagem em português: `brandName` acima de 60 caracteres ou com quebra de linha; `brandLink` que não seja `https://`, acima de 200 caracteres, com espaço ou com credencial (`user:pass@`); rodapé acima de 300 caracteres, com caractere de controle, com `{link}`/`{preco}`/`{preco_original}`/`{desconto}` ou com marcação de formatação do canal (`*`, `_`, `~`, `` ` ``, `<`, `>`, `[`, `]`).

#### Scenario: Link não https
- WHEN `brandLink` é "http://loja.com" ou "javascript:alert(1)"
- THEN 400 com mensagem em português dizendo que só https é aceito

#### Scenario: Link com credencial
- WHEN `brandLink` é "https://user:senha@loja.com"
- THEN 400 e nenhum registro é criado

#### Scenario: Rodapé acima do máximo
- WHEN o rodapé tem 301 caracteres
- THEN 400 "máximo de 300 caracteres"; com 300 exatos a resposta é 201

#### Scenario: Injeção de formatação
- WHEN o rodapé ou o nome contém "*negrito*", "<b>x</b>" ou "[texto](https://evil.com)"
- THEN 400 listando o caractere não permitido

#### Scenario: Variável proibida
- WHEN o rodapé contém `{link}`
- THEN 400 (regra de BR-CONT-008 preservada)

#### Scenario: Erros sem 500
- WHEN qualquer entrada acima é inválida
- THEN o status é 400, sem stack trace no corpo

### Requirement: A marca é aplicada na composição, igual na prévia e no envio
O sistema SHALL montar a mensagem final de cada alvo (corpo + aviso de afiliado + marca) pela mesma função usada na prévia e no publisher (`composePublicationMessage`, BR-PUB-011), respeitando o limite do canal (BR-CONT-007): só o corpo é encurtado.

#### Scenario: Prévia igual ao envio
- WHEN `POST /content/preview` e o envio ao mesmo alvo usam o mesmo conteúdo
- THEN o texto da prévia é idêntico ao texto entregue ao publisher

#### Scenario: Marca não cabe
- WHEN nem link, aviso e marca cabem no limite do canal
- THEN o envio falha com `TEXT_TOO_LONG` e nada é publicado

#### Scenario: Link de afiliado separado da marca
- WHEN há marca configurada
- THEN o link de afiliado do post e o aviso de afiliado continuam presentes e o `brandLink` nunca os substitui

#### Scenario: Alvo sem marca
- WHEN o alvo não tem assinatura
- THEN a mensagem final é a mesma de antes desta change

### Requirement: Publicação em grupos mantém opt-in, declaração de admin, limites e falha fechada
O sistema SHALL publicar a marca em grupos só pelos caminhos aprovados (WhatsApp em grupos, Telegram, assistido) sem relaxar BR-CHAN-016/017/018: sem aceite de risco registrado, sem declaração de bot admin e grupo só-admin-fala, ou fora do silêncio, teto e intervalo, o envio é recusado e nenhuma cota é gasta.

#### Scenario: Sem aceite de risco
- WHEN o usuário publica em grupo de WhatsApp sem aceite registrado
- THEN o envio é recusado em português, nada sai e a marca não muda o resultado

#### Scenario: Grupo sem declaração de admin
- WHEN a conexão do grupo não tem a declaração de bot admin e só-admin-fala
- THEN o publisher recusa

#### Scenario: Limites anti-banimento
- WHEN o teto diário, o teto por hora ou o intervalo mínimo do grupo é excedido
- THEN o envio falha fechado, com o motivo registrado no post, sem retry que burle o limite

#### Scenario: Marca inválida gravada antes
- WHEN a marca resolvida falha na revalidação no momento do envio
- THEN o alvo falha, sem publicar o texto sem a marca nem com a marca de outro usuário

### Requirement: Prévia por canal antes de publicar, acessível
O sistema SHALL mostrar, na tela de assinaturas, a mensagem final por canal enquanto o usuário digita, sem recarregar a página, e a prévia SHALL ser acessível a leitor de tela.

#### Scenario: Prévia instantânea
- WHEN o usuário edita nome, link ou rodapé
- THEN a prévia atualiza na mesma tela, sem recarga, e avisa quando passa do limite do canal

#### Scenario: Campos rotulados
- WHEN a tela é navegada por teclado e leitor de tela
- THEN cada campo tem rótulo associado, o erro de validação é anunciado (`role="alert"` ou `aria-describedby`) e a prévia fica em região com nome acessível e `aria-live="polite"`

#### Scenario: Estados
- WHEN a lista carrega, está vazia ou a API falha
- THEN há skeleton, estado vazio com chamada para criar e mensagem de erro em português com nova tentativa

#### Scenario: Salvar sem recarregar
- WHEN o usuário salva
- THEN a lista atualiza na mesma tela e a resposta nunca traz token, chave ou segredo
