# Proposal

## Why

Dois logins do mesmo usuário no mesmo segundo (por exemplo, registrar e logar em sequência, ou um duplo clique) geram o mesmo JWT: o payload é `{email, sub, role, name}` e o `iat` tem resolução de segundos. O hash do token é gravado em `Session.token`, que é `@unique`, então a segunda sessão falha com violação de unicidade e o login responde erro 500. Na validação manual, o login só funcionou depois de esperar cerca de 2 segundos.

## What Changes

- Todo token de sessão emitido passa a carregar um identificador aleatório criptograficamente seguro (claim `jti`), de modo que duas emissões nunca colidem, mesmo dentro do mesmo segundo.
- Os tokens já emitidos continuam válidos: a validação não exige o novo claim, e o formato da sessão no banco não muda.
- Teste cobrindo emissões consecutivas para o mesmo usuário.

## Capabilities

### New Capabilities
- `session-issuance`: emissão de sessões autenticadas, unicidade do token por emissão e compatibilidade com sessões existentes.

### Modified Capabilities
(nenhuma)

## Impact

- **Backend**: `packages/backend/src/modules/auth/auth.service.ts` (`issueSession`) e `auth.service.spec.ts`.
- **Banco**: nenhuma migration; `Session` permanece como está.
- **Frontend**: nenhum. O formulário de login já desabilita o botão durante o envio, e a correção no servidor cobre o duplo clique de qualquer forma.
