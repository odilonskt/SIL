## MODIFIED Requirements

### Requirement: Escrita em recurso de um dono é escopada e atômica
Toda atualização ou remoção de um recurso pertencente a um usuário (afiliado, conexão social, template de conteúdo, post de venda, campanha, chave de API, notificação) SHALL ser executada em uma única operação que inclui o identificador do recurso e o identificador do dono na mesma condição de busca, e SHALL verificar que exatamente um registro foi afetado antes de considerar a operação bem-sucedida.

#### Scenario: Dono atualiza seu próprio recurso
- **WHEN** um usuário autenticado solicita atualização de um recurso que lhe pertence
- **THEN** o recurso é atualizado e a operação retorna sucesso

#### Scenario: Usuário tenta alterar recurso de outro dono
- **WHEN** um usuário autenticado solicita atualização ou remoção de um recurso que pertence a outro usuário
- **THEN** o sistema responde como se o recurso não existisse (404), sem revelar que ele existe sob outro dono, e nenhum dado é alterado

#### Scenario: Recurso não existe
- **WHEN** um usuário autenticado solicita atualização ou remoção de um identificador que não corresponde a nenhum recurso
- **THEN** o sistema responde 404 e nenhum dado é alterado

#### Scenario: Revogar chave de API usa escrita escopada
- **WHEN** `ApiKeysService.revoke` revoga uma chave do próprio usuário
- **THEN** a escrita é feita por `updateOwned` sobre `{ id, userId }` e nenhum `apiKey.update({ where: { id } })` é chamado

#### Scenario: Marcar notificação como lida usa escrita escopada
- **WHEN** `NotificationsService.markAsRead` marca uma notificação do próprio usuário
- **THEN** a escrita é feita por `updateOwned` sobre `{ id, userId }` e nenhum `notification.update({ where: { id } })` é chamado

#### Scenario: Reconexão do TikTok Shop usa escrita escopada
- **WHEN** o retorno do OAuth do TikTok Shop encontra uma conexão existente do usuário
- **THEN** a credencial é regravada por `updateOwned` sobre `{ id, userId }` e nenhum `socialConnection.update({ where: { id } })` é chamado
