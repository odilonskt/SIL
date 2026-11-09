## Why

`POST /auth/forgot-password` responde a mesma mensagem para e-mail cadastrado e não cadastrado, mas o tempo difere:
o caminho "existe" aguarda `$transaction` (deleteMany + create do token), o enfileiramento do e-mail e o
`logAuthEvent` antes de responder; o caminho "não existe" volta logo após o `findUnique`. Dá para enumerar contas
medindo latência. Issue #95.

Evidência em `develop`: `packages/backend/src/modules/auth/auth.service.ts` (`forgotPassword`). O envio SMTP em si já
saiu do caminho da resposta (`MailService.sendPasswordResetEmail` só enfileira na fila `email-outbound`, com retry), então
o que resta é o trabalho de banco/Redis feito com `await`.

## What Changes

- `forgotPassword` passa a responder logo após o `findUnique` nos dois casos. Para conta existente e ativa, a gravação
  do token, o enfileiramento do e-mail e o log de auditoria rodam em segundo plano, sem `await`, com `catch` que só loga.
- O e-mail continua saindo pela fila `email-outbound` (5 tentativas, backoff exponencial), então falha transitória de
  SMTP não perde o reset. Falha ao gravar o token ou enfileirar fica só no log e não muda a resposta.
- Spec novo `auth.service.forgot-password.spec.ts`.

Fora de escopo: mover a gravação do token para uma fila própria (a janela de falha é só banco/Redis indisponível no
instante do pedido; o usuário pode pedir de novo). Normalização de e-mail (#76).

## Capabilities

### New Capabilities
- `password-reset`: o pedido de redefinição de senha não revela por tempo de resposta se o e-mail existe.

## Impact

- `packages/backend/src/modules/auth/auth.service.ts` (`forgotPassword`) e o spec novo ao lado.
