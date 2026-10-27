# Spec Delta

## Purpose

Define como o backend guarda, protege e usa credenciais de canais de terceiros (token de bot do Telegram, webhook do Discord) em `social-connections`, sem nunca confiar no cliente para decidir dono, destino ou formato do segredo.

## ADDED Requirements

### Requirement: Credencial cifrada em repouso e nunca devolvida
A credencial SHALL ser cifrada por `CredentialCryptoService` antes de ser gravada, e SHALL NOT aparecer, em texto puro ou cifrado, em nenhuma resposta da API (criação, atualização, listagem ou remoção) nem em log.

#### Scenario: Gravação cifrada
- **WHEN** `createOrUpdate` grava uma conexão do Telegram com `botToken = "123:ABC"`
- **THEN** o valor passado ao banco no campo `credential` não contém `123:ABC` e é decifrável de volta pelo `CredentialCryptoService`

#### Scenario: Resposta de criação ou atualização sem credencial
- **WHEN** `createOrUpdate` conclui com sucesso, criando ou atualizando
- **THEN** o objeto devolvido contém apenas `id`, `platform`, `label`, `isActive`, `createdAt` e `updatedAt`, sem o campo `credential`

#### Scenario: Listagem sem credencial
- **WHEN** `getByUser` lista as conexões
- **THEN** a consulta usa `select` sem `credential` e nenhum item devolvido o contém

### Requirement: Toda operação é escopada pelo dono
Toda leitura, atualização e remoção SHALL incluir `userId` (vindo do token autenticado, nunca do corpo ou da URL) na condição de busca. Atualizar ou remover uma conexão SHALL ser uma única operação atômica sobre `id` e `userId`, conforme o requisito de `owned-resource-writes`, e SHALL responder 404 quando o recurso não existir ou pertencer a outro usuário.

#### Scenario: Listagem só do próprio usuário
- **WHEN** `getByUser` é chamado com o `userId` de A
- **THEN** a condição de busca contém `userId = A` e nunca devolve conexões de B

#### Scenario: Remover conexão de outro usuário
- **WHEN** o usuário A remove o `id` de uma conexão que pertence a B
- **THEN** responde 404 como se não existisse, nada é apagado e nenhuma auditoria de revogação é gravada

#### Scenario: Remoção do próprio recurso
- **WHEN** o dono remove sua conexão
- **THEN** a remoção é feita com `deleteMany` sobre `{ id, userId }` verificando `count = 1`, e a auditoria `SOCIAL_CONNECTION_REVOKED` é gravada

#### Scenario: Atualização do próprio recurso
- **WHEN** o dono reenvia a credencial de uma plataforma que já tinha conexão
- **THEN** a atualização é feita com `updateMany` sobre `{ id, userId }` verificando `count = 1` e a auditoria `SOCIAL_CONNECTION_UPDATED` é gravada

#### Scenario: Descriptografia só do dono
- **WHEN** `getDecryptedCredential` é chamado para o usuário A e A não tem conexão do provedor
- **THEN** devolve `null`, mesmo que B tenha uma

### Requirement: Provedor e formato da credencial são validados no servidor
O provedor SHALL ser um de `telegram` ou `discord` e a credencial SHALL ter os campos exigidos pelo provedor (`botToken` e `chatId` para Telegram, `webhookUrl` para Discord). Qualquer outro valor SHALL ser recusado com 400, sem chamada de rede e sem escrita.

#### Scenario: Provedor desconhecido
- **WHEN** `createOrUpdate` ou `getByUser` recebe um provedor fora da lista
- **THEN** lança `BadRequestException`, sem gravar nada

#### Scenario: Credencial incompleta
- **WHEN** a credencial do Telegram não traz `chatId`
- **THEN** lança `BadRequestException` e nenhuma chamada de rede é feita

### Requirement: O teste de conexão não confia em destino enviado pelo cliente
Antes de salvar, o sistema SHALL testar a conexão, e SHALL NOT fazer requisição a um destino escolhido pelo cliente fora da lista de hosts permitidos. O webhook do Discord SHALL ser aceito somente com `https` em `discord.com` ou `discordapp.com` (e subdomínios) e caminho `/api/webhooks/`. Se o teste falhar, nada SHALL ser gravado e a mensagem devolvida SHALL ser fixa por provedor, sem o texto de erro da biblioteca de rede.

#### Scenario: Webhook de host não permitido
- **WHEN** `createOrUpdate` recebe `webhookUrl = "http://169.254.169.254/latest/meta-data"` ou `"https://dominio-invalido.example/api/webhooks/1/x"`
- **THEN** lança `BadRequestException` e `fetch` não é chamado

#### Scenario: Teste de conexão falha
- **WHEN** a chamada ao Telegram responde erro
- **THEN** lança `BadRequestException` e nada é gravado nem auditado

#### Scenario: Erro de rede não vaza o segredo
- **WHEN** `fetch` rejeita com um `Error` cuja mensagem contém o `botToken`
- **THEN** a mensagem da exceção devolvida ao cliente não contém o `botToken`

#### Scenario: Teste bem-sucedido
- **WHEN** o provedor responde com sucesso (dublê de `fetch`)
- **THEN** a conexão é gravada cifrada, com `label` `"<provedor> Connection"`, e a auditoria de criação é gravada

### Requirement: O serviço de cifra protege e detecta adulteração
`CredentialCryptoService` SHALL cifrar com AES-256-GCM usando IV aleatório por operação, SHALL devolver exatamente o texto original ao decifrar, SHALL falhar ao decifrar dado adulterado ou malformado e SHALL recusar operar sem `CREDENTIAL_ENCRYPTION_KEY`.

#### Scenario: Ida e volta
- **WHEN** um texto é cifrado e depois decifrado com a mesma chave
- **THEN** o resultado é idêntico ao original

#### Scenario: IV aleatório
- **WHEN** o mesmo texto é cifrado duas vezes
- **THEN** os dois resultados são diferentes

#### Scenario: Dado adulterado ou malformado
- **WHEN** um byte do texto cifrado é alterado, ou o formato não tem as três partes `iv:tag:dados`
- **THEN** decifrar lança erro e não devolve texto

#### Scenario: Chave ausente
- **WHEN** `CREDENTIAL_ENCRYPTION_KEY` não está configurada
- **THEN** cifrar e decifrar lançam `InternalServerErrorException` citando a variável ausente, sem expor valor algum
