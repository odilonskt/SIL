# Spec Delta

## Purpose

Só quem controla um endereço de e-mail consegue inscrevê-lo nos avisos de status; ninguém consegue usar a inscrição
para disparar e-mail em massa para terceiros nem cancelar a inscrição de outra pessoa por pré-fetch de link.

## ADDED Requirements

### Requirement: Inscrição exige confirmação por e-mail
`POST /status/subscribe` SHALL criar o inscrito como **não confirmado** (`confirmedAt = null`), guardar apenas o **hash** (sha256) de um token de confirmação aleatório com validade de 48 h e enviar um único e-mail de confirmação cujo link aponta para `${FRONTEND_URL}/status/confirm?token=<token>`. O e-mail SHALL ser normalizado (`trim` e minúsculas) antes de qualquer busca ou gravação.

#### Scenario: Endereço novo
- **WHEN** `subscribe('Vitima@Exemplo.com')` é chamado e não há inscrito
- **THEN** uma linha é criada com `email = 'vitima@exemplo.com'`, `confirmedAt = null`, `confirmTokenHash` igual ao sha256 do token enviado (o token em texto puro não é gravado) e `confirmExpiresAt` 48 h à frente, e `MailService` envia exatamente um e-mail de confirmação

#### Scenario: Ninguém recebe aviso antes de confirmar
- **WHEN** `notifySubscribers` roda e existem inscritos confirmados e não confirmados
- **THEN** a consulta usa `where: { confirmedAt: { not: null } }` e apenas os confirmados recebem o e-mail

### Requirement: A confirmação é um POST com token no corpo
`POST /status/confirm` com `{ token }` SHALL marcar `confirmedAt` com a data atual e apagar `confirmTokenHash` e `confirmExpiresAt` quando o hash do token bate com um inscrito não confirmado e não expirado, e SHALL responder 400 com mensagem genérica em qualquer outro caso (token desconhecido, expirado, já usado ou ausente). Um `GET` SHALL NOT confirmar nada.

#### Scenario: Token válido
- **WHEN** `POST /status/confirm` recebe o token enviado por e-mail dentro de 48 h
- **THEN** a resposta é 200, `confirmedAt` fica preenchido e `confirmTokenHash` fica nulo

#### Scenario: Token expirado, reutilizado ou inventado
- **WHEN** `POST /status/confirm` recebe um token expirado, já usado ou inexistente
- **THEN** a resposta é 400, com a mesma mensagem nos três casos, e nenhuma linha é alterada

#### Scenario: Corpo inválido
- **WHEN** `POST /status/confirm` chega sem `token`, com `token` vazio ou com campo extra
- **THEN** a resposta é 400 pela validação do DTO

### Requirement: Reenvio limitado por endereço e resposta sem enumeração
O sistema SHALL enviar no máximo um e-mail de confirmação por endereço por hora (controle por `confirmationSentAt` no banco) e `POST /status/subscribe` SHALL responder com o mesmo corpo e o mesmo código HTTP para endereço novo, pendente ou já confirmado, de modo que a resposta não revele se o endereço já estava inscrito.

#### Scenario: Chamadas repetidas para a mesma vítima
- **WHEN** `subscribe` é chamado 10 vezes em 1 minuto com o mesmo endereço (variando maiúsculas e minúsculas)
- **THEN** `MailService` envia exatamente 1 e-mail e as 10 respostas são idênticas

#### Scenario: Reenvio depois de 1 hora
- **WHEN** o inscrito está pendente e `confirmationSentAt` tem mais de 1 hora
- **THEN** um novo token é gerado (o hash anterior deixa de valer), um novo e-mail é enviado e `confirmationSentAt` é atualizado

#### Scenario: Endereço já confirmado
- **WHEN** `subscribe` é chamado para um endereço já confirmado
- **THEN** nenhum e-mail é enviado, nada é alterado e a resposta é igual à de endereço novo

### Requirement: `subscribe` tem limite por IP
`POST /status/subscribe` SHALL aplicar `@Throttle` do throttler `default` com limite de 5 requisições por 60 s por IP.

#### Scenario: Sexta tentativa no minuto
- **WHEN** o mesmo IP faz 6 chamadas a `POST /status/subscribe` em 60 s (com `ThrottlerGuard` ativo no teste)
- **THEN** a sexta responde 429

### Requirement: Cancelar inscrição é um POST e o GET antigo não tem efeito
`POST /status/unsubscribe` com `{ token }` SHALL apagar somente o inscrito cujo `unsubscribeToken` é igual ao informado e SHALL responder 400 sem token. `GET /status/unsubscribe?token=<t>` SHALL apenas redirecionar (302) para `${FRONTEND_URL}/status/unsubscribe?token=<t codificado>`, sem consultar nem escrever no banco; sem `token`, SHALL responder 400. Os links de cancelamento dos e-mails novos SHALL apontar para a página do frontend.

#### Scenario: POST com token válido
- **WHEN** `POST /status/unsubscribe` recebe `{ token: "<token existente>" }`
- **THEN** `deleteMany` é chamado com `where: { unsubscribeToken: "<token>" }` e a resposta é 200

#### Scenario: POST sem token
- **WHEN** `POST /status/unsubscribe` recebe `{}` ou `{ token: "" }`
- **THEN** a resposta é 400 e `deleteMany` não é chamado

#### Scenario: GET de pré-fetch não cancela
- **WHEN** `GET /status/unsubscribe?token=abc` é chamado (por exemplo, por um scanner de e-mail)
- **THEN** a resposta é 302 para a página do frontend e nenhuma chamada a `statusSubscriber` é feita

#### Scenario: E-mail de aviso
- **WHEN** `notifySubscribers` envia um aviso
- **THEN** o link de cancelamento de cada e-mail começa com `${FRONTEND_URL}/status/unsubscribe?token=` e contém o token do próprio inscrito

### Requirement: As páginas do frontend só agem no clique
As páginas `/status/confirm` e `/status/unsubscribe` SHALL ler `token` da URL, mostrar um botão e só chamar `POST /status/confirm` ou `POST /status/unsubscribe` quando a pessoa clicar, e SHALL mostrar o resultado (sucesso ou erro) com textos traduzidos nos 7 idiomas de `messages/`.

#### Scenario: Carregar a página não chama a API
- **WHEN** a página `/status/confirm?token=abc` é renderizada em teste
- **THEN** `api.post` não foi chamado

#### Scenario: Clique envia o token
- **WHEN** a pessoa clica no botão de confirmar
- **THEN** `api.post` é chamado com `"/status/confirm"` e `{ token: "abc" }` e o texto de sucesso aparece

#### Scenario: Texto do formulário de inscrição
- **WHEN** a inscrição em `/status` é enviada com sucesso
- **THEN** a mensagem informa que um link de confirmação foi enviado por e-mail (não "inscrição confirmada"), em todos os idiomas

### Requirement: Inscrições não confirmadas expiram
O job diário de retenção SHALL apagar `StatusSubscriber` com `confirmedAt = null` e `createdAt` com mais de 7 dias.

#### Scenario: Limpeza
- **WHEN** o job roda e existem um inscrito pendente de 8 dias, um pendente de 1 dia e um confirmado de 30 dias
- **THEN** apenas o pendente de 8 dias é apagado

### Requirement: Inscritos anteriores continuam recebendo aviso
A migration SHALL marcar os inscritos já existentes como confirmados (`confirmedAt = createdAt`), de modo que a mudança não derrube a lista atual.

#### Scenario: Migração de dados
- **WHEN** `prisma migrate deploy` roda sobre um banco com N inscritos
- **THEN** `select count(*) from "StatusSubscriber" where "confirmedAt" is null` devolve 0 e a contagem total continua N
