## ADDED Requirements

### Requirement: `/divulgar` só abre para quem tem plano com automação
`TelegramProductWizardService.startDivulgar` SHALL consultar `PlanAccessService.hasAutomationAccess(userId)` antes de
qualquer outra leitura ou escrita. Sem acesso, o bot SHALL responder uma mensagem que cita os planos Profissional e
Agência com assinatura ativa e o painel, SHALL NOT listar links, SHALL NOT gravar `TelegramConversationState` e SHALL
NOT criar `SalesPost`.

#### Scenario: Plano sem automação tenta abrir o fluxo
- **WHEN** um usuário vinculado, cujo `hasAutomationAccess` é `false`, envia `/divulgar`
- **THEN** o bot responde com a mensagem de plano, `affiliateLink.findMany` não é chamado, nenhum estado de conversa é
  gravado e `SalesPostsService.create` não é chamado

#### Scenario: Plano com automação segue o fluxo de sempre
- **WHEN** um usuário vinculado, cujo `hasAutomationAccess` é `true` e que tem link de produto aprovado, envia `/divulgar`
- **THEN** o bot lista os links e grava o passo `DIVULGAR_LINK`, exatamente como antes da mudança

### Requirement: O post só é criado se o plano ainda vale no último passo
`TelegramProductWizardService.onDivulgarMessage` SHALL consultar `hasAutomationAccess(userId)` imediatamente antes de
`SalesPostsService.create`. Sem acesso, SHALL limpar o estado da conversa, responder a mensagem de plano e SHALL NOT
chamar `SalesPostsService.create`.

#### Scenario: Plano perdido no meio da conversa
- **WHEN** o usuário abriu `/divulgar` com plano válido, escolheu link e canal, e a assinatura deixa de dar automação
  antes de ele enviar o texto do post
- **THEN** ao enviar o texto, o bot limpa o estado, responde a mensagem de plano e `SalesPostsService.create` não é chamado

#### Scenario: Plano continua válido até o fim
- **WHEN** o usuário envia o texto do post com `hasAutomationAccess` verdadeiro
- **THEN** `SalesPostsService.create` é chamado com `message`, `affiliateLinkId` e `connectionIds: [connectionId]`, e o
  bot confirma "Post agendado!"

### Requirement: A falha da checagem de plano nunca publica
Se `hasAutomationAccess` lançar erro (banco indisponível), o bot SHALL NOT criar o post e SHALL responder a mensagem
genérica de falha já usada pelo fluxo.

#### Scenario: Erro ao consultar o plano
- **WHEN** `hasAutomationAccess` rejeita no último passo
- **THEN** `SalesPostsService.create` não é chamado e o usuário recebe a mensagem de erro amigável do fluxo
