## ADDED Requirements

### Requirement: Nenhum evento sem consentimento
O cliente de eventos (`lib/analytics.ts`) SHALL NOT enviar nem enfileirar eventos enquanto não houver aceite registrado
em `sil-consent` com a versão atual. Com recusa, com `navigator.globalPrivacyControl === true` ou com
`NEXT_PUBLIC_ENABLE_ANALYTICS` diferente de `"true"`, `track()` SHALL ser uma operação vazia. Revogar o consentimento
SHALL apagar a fila e o `session_id` imediatamente.

#### Scenario: Antes do aceite
- **WHEN** a página carrega sem `sil-consent` e o usuário navega por três rotas
- **THEN** nenhuma requisição a `/events` é feita

#### Scenario: GPC ativo
- **WHEN** `navigator.globalPrivacyControl` é `true`
- **THEN** o banner não oferece aceite automático e `track()` não enfileira nada

#### Scenario: Revogação
- **WHEN** o usuário aceita, gera eventos e depois recusa em "Preferências de cookies"
- **THEN** a fila fica vazia, `sil-analytics-session` é removido e nenhum envio acontece depois

### Requirement: Banner de consentimento acessível e equilibrado
O banner SHALL oferecer "Aceitar" e "Recusar" com o mesmo destaque visual, SHALL ser operável por teclado sem prender o
foco, SHALL ter texto nos 7 idiomas e SHALL ficar acessível de novo pelo link "Preferências de cookies" no rodapé.

#### Scenario: Recusar com teclado
- **WHEN** o usuário chega ao banner com Tab e aciona "Recusar"
- **THEN** a escolha é gravada, o banner fecha e o foco volta para o conteúdo

### Requirement: Eventos de lista fechada, sem dado pessoal
`track()` SHALL aceitar só `page_view`, `feature_used`, `button_clicked` e `form_completed`, com propriedades de uma lista
fechada tipada (`route`, `feature`, `buttonId`, `formId`, `success`). Os valores SHALL ser enum, booleano ou identificador
estático do código. Texto digitado pelo usuário, e-mail, nome, id de usuário ou recurso, query string e hash SHALL NOT ser
enviados. `page_view.route` SHALL ser o caminho normalizado, com segmentos dinâmicos como `[id]`.

#### Scenario: Caminho com id e query
- **WHEN** o usuário abre `/products/8f14e45f?search=fone`
- **THEN** o evento enviado tem `route: "/products/[id]"`, sem query

#### Scenario: Propriedade desconhecida
- **WHEN** o código chama `track("button_clicked", { buttonId: "x", email: "a@b.c" })` (forçando o tipo)
- **THEN** o lote enviado não contém `email`

### Requirement: Sessão anônima com rotação
O `session_id` SHALL ser um UUID v4 gerado no navegador, guardado em `sessionStorage` (`sil-analytics-session`) e renovado
depois de 30 minutos sem atividade. SHALL NOT ser cookie e SHALL NOT ser combinado no cliente com dados da conta.

#### Scenario: Inatividade
- **WHEN** passam 31 minutos sem evento e um novo `page_view` acontece
- **THEN** o lote usa um `sessionId` diferente do anterior

### Requirement: Envio que nunca atrapalha a UI
Os eventos SHALL ser enviados em lotes de até 20 por `lib/api.ts` (`sendEvents`, com `keepalive`), a cada 10 s, ao completar
20 eventos ou quando a aba ficar oculta. A fila SHALL ter no máximo 50 eventos. Uma falha SHALL ter uma única nova
tentativa e depois descartar o lote, sem lançar erro, sem log de dados e sem afetar a tela. O envio SHALL ir só para a
origem da API (sem script nem domínio de terceiros).

#### Scenario: API fora do ar
- **WHEN** `POST /events` falha duas vezes seguidas
- **THEN** o lote é descartado, nenhuma exceção chega aos componentes e a navegação continua normal

#### Scenario: Sem terceiros
- **WHEN** se executa `rg -n "googletagmanager|gtag\(|posthog|segment|mixpanel" packages/frontend/src`
- **THEN** a saída é vazia

### Requirement: Contagem e validação são do servidor
O frontend SHALL tratar `POST /events` (contrato em `design.md` D1) como a única forma de registrar uso. SHALL NOT mostrar
ao usuário contagens calculadas a partir dos próprios eventos e SHALL NOT enviar `userId`. A associação com a conta é
feita pelo servidor a partir do cookie.

#### Scenario: Corpo sem identidade
- **WHEN** o teste captura um lote enviado por um usuário logado
- **THEN** o corpo contém só `sessionId` e `events`, sem `userId`, e-mail ou nome
