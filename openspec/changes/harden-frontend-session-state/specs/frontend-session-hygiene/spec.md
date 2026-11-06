## ADDED Requirements

### Requirement: Logout só se declara concluído quando o servidor encerra a sessão
`logout()` SHALL chamar `POST /auth/logout`. Com 2xx ou 401, SHALL limpar o usuário em memória, avisar as outras abas e
navegar com recarga completa para `/login` (`location.replace`). Com falha de rede ou 5xx, SHALL manter a sessão na tela,
mostrar um `Alert` com "Não foi possível sair. Tente novamente" (traduzido) e um botão de nova tentativa, e SHALL NOT logar o
objeto de erro.

#### Scenario: Logout bem-sucedido
- **WHEN** o teste chama `logout()` com `POST /auth/logout` respondendo 200
- **THEN** `location.replace` é chamado com `/login` e o canal de auth recebe `{ type: "logout" }`

#### Scenario: Sessão já expirada
- **WHEN** `POST /auth/logout` responde 401
- **THEN** o comportamento é o mesmo do logout bem-sucedido

#### Scenario: Falha de rede
- **WHEN** `POST /auth/logout` falha sem resposta
- **THEN** o usuário continua na tela, o alerta com nova tentativa aparece com `role="alert"` e `location.replace` não é chamado

### Requirement: Outras abas acompanham login e logout
O frontend SHALL publicar `{ type: "logout" }` e `{ type: "login" }` no `BroadcastChannel("sil-auth")`, sem nenhum dado do
usuário. Ao receber `logout`, uma aba SHALL navegar com recarga completa para `/login`. Ao receber `login`, SHALL recarregar
a rota atual. Sem suporte a `BroadcastChannel`, nada SHALL quebrar.

#### Scenario: Duas abas
- **WHEN** o usuário sai na aba A com a aba B aberta em `/dashboard`
- **THEN** a aba B vai para `/login` sem mostrar mais nenhum dado da conta

#### Scenario: Mensagem sem dado pessoal
- **WHEN** o teste captura as mensagens publicadas no canal
- **THEN** cada uma tem só a chave `type`

### Requirement: Voltar no navegador e troca de conta não reexibem outra conta
O shell autenticado SHALL ouvir `pageshow` e, quando `event.persisted` for verdadeiro, SHALL consultar `/auth/me`. Com 401,
SHALL ir para `/login` com `location.replace`. Com um `id` diferente do usuário em memória, SHALL recarregar a página.

#### Scenario: Voltar depois de sair
- **WHEN** o usuário sai e aperta Voltar, e a página volta do bfcache
- **THEN** `/auth/me` é consultado, responde 401 e a tela vai para `/login`

#### Scenario: Outra conta entrou em outra aba
- **WHEN** `/auth/me` devolve um `id` diferente do usuário em memória
- **THEN** a página recarrega e mostra só os dados da conta nova

### Requirement: JSON-LD com escape efetivo
`HomeJsonLd` SHALL serializar com `JSON.stringify` e trocar todo `<` pela sequência literal de 6 caracteres `<`. O
`dangerouslySetInnerHTML` SHALL existir só em `components/ui/chart.tsx` e `components/home/home-json-ld.tsx`.

#### Scenario: Texto que tenta fechar a tag
- **WHEN** `yarn --cwd packages/frontend test home-json-ld` simula uma mensagem de FAQ (`messages`) igual a `</script><script>alert(1)</script>`
- **THEN** o `__html` não contém `<`, contém `</script>`, e `JSON.parse` devolve o texto original

#### Scenario: Lista permitida
- **WHEN** `src/security-guards.test.ts` procura `dangerouslySetInnerHTML` em `src/` (sem testes)
- **THEN** só os dois arquivos permitidos aparecem

### Requirement: Nada sensível no armazenamento do navegador nem no console
O código de `src/` SHALL usar `localStorage`/`sessionStorage` só com as chaves da lista permitida (`design.md` D6) e SHALL
NOT gravar token, e-mail, nome ou id de usuário. SHALL NOT passar o objeto de erro do axios a `console.*`.

#### Scenario: Guarda de armazenamento
- **WHEN** `src/security-guards.test.ts` encontra uma chave fora da lista em `localStorage.setItem` ou `sessionStorage.setItem`
- **THEN** o teste falha com o caminho do arquivo

#### Scenario: Guarda de console
- **WHEN** o teste varre `src/` atrás de `console.(error|warn|log)(` com um identificador `error`/`err` como argumento
- **THEN** não há ocorrências

### Requirement: Proteções que dependem do backend não são simuladas no cliente
O frontend SHALL NOT implementar, só no cliente, nada que pareça proteger dados ou rotas (ocultar rota por flag local,
checar papel vindo do cliente, apagar cookie `httpOnly` por JS). Proteção de rota no servidor, relatório de CSP e
`Cache-Control` SHALL aguardar os contratos de `design.md` D3 a D5.

#### Scenario: Sem checagem de papel local
- **WHEN** a revisão (`security`) lê o diff desta change
- **THEN** nenhuma decisão de acesso usa `user.role` sem que a rota correspondente do backend também imponha o papel
