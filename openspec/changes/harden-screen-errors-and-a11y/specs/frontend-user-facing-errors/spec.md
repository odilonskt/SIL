## ADDED Requirements

### Requirement: Texto do servidor só chega à tela em 400, 403, 409, 422 e 429
`getApiErrorMessage(error, fallback)` SHALL devolver `response.data.message` apenas quando o status HTTP for 400, 403,
409, 422 ou 429 e a mensagem (a primeira, se for array) for uma `string` não vazia de até 200 caracteres. Em qualquer outro caso
SHALL devolver o `fallback`. Os status aceitos SHALL estar numa única constante, e `getApiErrorStatus(error)` SHALL
devolver o status HTTP de um erro do axios, ou `undefined` se não houver resposta.

#### Scenario: Validação e conflito passam
- **WHEN** `getApiErrorMessage` recebe um erro 400 com `message: "Email já em uso"`, um 409 com `message: "Já existe"`,
  um 422 com `message: "Campo inválido"`, um 403 com `message: "Limite de 30 publicações por mês do seu plano atingido"`
  e um 429 com `message: "Muitas requisições"`
- **THEN** devolve cada uma dessas mensagens, respectivamente

#### Scenario: Array devolve só a primeira mensagem
- **WHEN** recebe um erro 400 com `message: ["campo obrigatório", "outro erro"]`
- **THEN** devolve `campo obrigatório`

#### Scenario: Servidor com erro interno não vaza
- **WHEN** recebe erros 500, 502 e 503 com `message: "connect ECONNREFUSED 10.0.0.5:5432"`
- **THEN** devolve o `fallback` nos três casos

#### Scenario: Outros 4xx usam o fallback
- **WHEN** recebe erros 401, 404 e 418 com `message` de texto
- **THEN** devolve o `fallback` nos três casos

#### Scenario: Rede e timeout
- **WHEN** recebe um `AxiosError` sem `response` (código `ERR_NETWORK`) e outro com código `ECONNABORTED`
- **THEN** devolve o `fallback` nos dois casos

#### Scenario: Mensagem inadequada
- **WHEN** recebe um erro 400 com `message: []`, outro com `message` de 201 caracteres e outro com `message: 42`
- **THEN** devolve o `fallback` nos três casos

#### Scenario: Erro que não é do axios
- **WHEN** recebe `new Error("stack trace sensível")`, a string `"x"` e `null`
- **THEN** devolve o `fallback` e nunca o texto do erro

#### Scenario: Status do erro
- **WHEN** `getApiErrorStatus` recebe um erro do axios 401 e depois um `Error` comum
- **THEN** devolve `401` e `undefined`

### Requirement: Nenhuma tela mostra `Error.message`, `digest` ou `stack`
Componentes de carregamento de dados SHALL exibir ao usuário apenas texto fixo do componente ou o retorno de
`getApiErrorMessage`; SHALL NOT exibir `error.message`, `digest` nem `stack` de um `Error` capturado. O componente
`LoadError` SHALL aceitar a mensagem só como `string`, nunca como objeto `Error`.

#### Scenario: Erro genérico capturado
- **WHEN** uma chamada de API rejeita com `new Error("Network Error")` em um componente que usa `LoadError`
- **THEN** o texto exibido é o texto fixo do componente e não contém `Network Error`

### Requirement: Falha de API nunca aparece como vazio nem como carregamento eterno
As telas `NotificationsList`, `StatsCards`, `ActivityFeed` e `CredentialsPage` SHALL, quando a carga de dados falha,
exibir um `LoadError` com `role="alert"` e um botão "Tentar novamente" que repete a chamada, e SHALL NOT exibir o estado
"vazio" nem manter o esqueleto de carregamento. O estado vazio SHALL aparecer somente quando a API respondeu com sucesso
e sem itens. Um único componente `LoadError`, composto por `Alert` e `Button` de `components/ui`, SHALL servir às quatro
telas.

#### Scenario: Notificações com falha
- **WHEN** `GET /notifications` rejeita com status 500
- **THEN** a lista mostra um alerta com "Tentar novamente" e não mostra "Nenhuma notificação ainda."

#### Scenario: Notificações com resposta vazia
- **WHEN** `GET /notifications` responde `[]`
- **THEN** a lista mostra "Nenhuma notificação ainda." e nenhum alerta de erro

#### Scenario: Retry recupera
- **WHEN** a carga de notificações falhou, a pessoa aciona "Tentar novamente" e `GET /notifications` passa a responder
  com uma notificação
- **THEN** o alerta some e a notificação aparece; a rota foi chamada duas vezes

#### Scenario: Cartões do dashboard com falha
- **WHEN** `GET /analytics/dashboard` rejeita
- **THEN** `StatsCards` mostra um alerta com "Tentar novamente" em vez dos seis esqueletos, e a seção mantém o
  `aria-label` "Estatísticas do sistema"

#### Scenario: Atividade recente com falha
- **WHEN** `GET /activity/me` rejeita
- **THEN** `ActivityFeed` mostra o alerta com "Tentar novamente" e não mostra "Sua atividade vai aparecer aqui"

#### Scenario: Carregar mais com falha
- **WHEN** a primeira página de atividade carregou e a chamada de "Carregar mais" rejeita
- **THEN** os itens já exibidos continuam visíveis, aparece uma mensagem de que não foi possível carregar mais e o botão
  "Carregar mais" fica habilitado para nova tentativa

#### Scenario: Credenciais com falha nas tags
- **WHEN** `GET /marketplace-tags` rejeita
- **THEN** `CredentialsPage` mostra o alerta com "Tentar novamente" no lugar do cartão de tags de afiliado, e a seção de
  chaves de API continua visível

#### Scenario: Uma só implementação de erro com retry
- **WHEN** se procura o texto "Tentar novamente" em `notifications-list.tsx`, `stats-cards.tsx`, `activity-feed.tsx`,
  `credentials-page.tsx` e `session-required.tsx`
- **THEN** a busca não devolve nenhum resultado: o botão vem de `ui/load-error.tsx`, que as cinco telas importam

#### Scenario: Marcar todas como lidas falha
- **WHEN** a pessoa aciona "Marcar todas como lidas" e `POST /notifications/read-all` rejeita
- **THEN** aparece uma mensagem de erro com `role="alert"`, o botão volta a ficar habilitado e nenhuma notificação é
  mostrada como lida

### Requirement: Telas sem sessão oferecem caminho de saída
Toda tela que hoje exibe "Você precisa estar logado ..." SHALL usar o componente `SessionRequired`, que mostra a
mensagem da tela e um link "Entrar" para `/login`. Quando a verificação de sessão falhou por rede, timeout ou 5xx (não por
401), `AuthProvider` SHALL expor `sessionCheckFailed = true` e `SessionRequired` SHALL mostrar que não foi possível
verificar a sessão, com "Tentar novamente" que refaz a verificação, em vez de mandar a pessoa ao login.

#### Scenario: Visitante sem sessão
- **WHEN** `/auth/me` responde 401 e uma das telas é renderizada
- **THEN** a tela mostra a mensagem dela e um link "Entrar" com `href="/login"`, sem botão "Tentar novamente"

#### Scenario: Falha ao verificar a sessão
- **WHEN** `/auth/me` falha com erro de rede (ou 503) e uma das telas é renderizada
- **THEN** aparece "Não foi possível verificar sua sessão" com o botão "Tentar novamente" e não aparece "Entrar"

#### Scenario: Retry da sessão
- **WHEN** a pessoa aciona "Tentar novamente" e `/auth/me` passa a responder com um usuário
- **THEN** `sessionCheckFailed` volta a `false` e a tela mostra o conteúdo normal

#### Scenario: As doze telas usam o componente
- **WHEN** se procura `SessionRequired` em `packages/frontend/src`
- **THEN** ele é usado por `affiliate-links-list`, `require-role`, `automations-page`, `feedback-list`,
  `notifications-list`, `products-list`, `profile-form`, `reports-page`, `billing-page`, `change-password-form`,
  `credentials-page` e `users-list`, e nenhum desses arquivos mantém um `<p>` solto com "Você precisa estar logado"

### Requirement: Login e troca de senha dizem a causa certa depois da regra de status
A tela de login SHALL exibir "Credenciais inválidas" somente quando a API responde 401; para 5xx, rede ou timeout SHALL
exibir um texto genérico de falha temporária. A troca de senha SHALL exibir "Senha atual incorreta." quando a API
responde 401 e o texto do servidor ou o `fallback` nos demais casos conforme a regra de status.

#### Scenario: Senha errada no login
- **WHEN** `POST /auth/login` responde 401
- **THEN** o formulário mostra "Credenciais inválidas"

#### Scenario: Servidor fora no login
- **WHEN** `POST /auth/login` responde 500 ou falha por rede
- **THEN** o formulário mostra uma mensagem de falha temporária e não mostra "Credenciais inválidas"

#### Scenario: Senha atual incorreta
- **WHEN** a troca de senha recebe 401 com `message: "Senha atual incorreta"`
- **THEN** o formulário mostra "Senha atual incorreta."
