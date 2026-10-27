# Spec Delta

## Purpose

Define o essencial de chamados de suporte e notificações do usuário: cada pessoa só vê e age sobre o que é seu, e a equipe de suporte responde por rotas separadas.

## ADDED Requirements

### Requirement: Notificações pertencem a um único usuário
Listar, contar e marcar notificações como lidas SHALL sempre filtrar pelo `userId` autenticado. Marcar uma notificação de outro usuário SHALL responder 404.

#### Scenario: Listagem do próprio usuário
- **WHEN** `findAll` ou `countUnread` é chamado para o usuário A
- **THEN** a consulta contém `userId = A`, a listagem é limitada a 50 itens em ordem decrescente de criação, e o `select` não traz campos além dos públicos

#### Scenario: Marcar notificação de outro usuário
- **WHEN** o usuário A marca como lida uma notificação de B
- **THEN** lança `NotFoundException` e nada é atualizado

#### Scenario: Marcar todas
- **WHEN** `markAllAsRead` é chamado para A
- **THEN** atualiza somente notificações de A ainda não lidas

### Requirement: Chamados de suporte são do usuário que os abriu
O usuário SHALL ver e criar apenas os próprios chamados (`userId` do token). A visão de todos os chamados e a resposta SHALL exigir papel `ADMIN` ou `SUPPORT`.

#### Scenario: Abertura de chamado
- **WHEN** o usuário A abre um chamado
- **THEN** o chamado é gravado com `userId = A`, uma auditoria `SUPPORT_TICKET_CREATED` é gravada, A recebe uma notificação e um e-mail de confirmação, e a resposta não inclui o e-mail do usuário

#### Scenario: Listagem do usuário
- **WHEN** `findAll` é chamado para A
- **THEN** a consulta contém `userId = A`

#### Scenario: Rotas administrativas protegidas
- **WHEN** se inspeciona `GET /support/tickets/admin` e `PATCH /support/tickets/admin/:id`
- **THEN** ambas usam `RolesGuard` com papéis `ADMIN` e `SUPPORT`

### Requirement: Responder um chamado avisa quem o abriu
Ao responder, o sistema SHALL atualizar status (e resposta, quando houver), gravar auditoria `SUPPORT_TICKET_UPDATED` com o responsável como autor e avisar o dono do chamado por notificação e por e-mail. Chamado inexistente SHALL responder 404 sem efeito colateral.

#### Scenario: Resposta com texto
- **WHEN** a equipe responde com `reply` e `status`
- **THEN** o chamado recebe `adminReply` e `respondedAt`, o dono do chamado (não o admin) recebe a notificação e o e-mail, e a auditoria é gravada

#### Scenario: Mudança de status sem resposta
- **WHEN** a equipe só muda o status
- **THEN** `adminReply` e `respondedAt` não são alterados e a notificação diz que o status mudou

#### Scenario: Chamado inexistente
- **WHEN** a resposta aponta para um chamado que não existe
- **THEN** lança `NotFoundException` e não grava auditoria, notificação nem e-mail

### Requirement: Filtro de status inválido é recusado
O filtro `status` da visão administrativa SHALL aceitar somente `OPEN`, `IN_PROGRESS` ou `CLOSED`; qualquer outro valor SHALL ser recusado com 400, nunca repassado ao banco.

#### Scenario: Status inválido
- **WHEN** `GET /support/tickets/admin?status=banana` é chamado
- **THEN** a resposta é 400 e nenhuma consulta é feita

#### Scenario: Sem filtro
- **WHEN** `findAllForAdmin` é chamado sem `status`
- **THEN** devolve todos os chamados com os dados básicos do autor (`id`, `name`, `email`)
