---
name: debug-ambiente
description: Diagnóstico rápido do ambiente local do SIL por sintoma - e-mail não chega, login não manda e-mail, backend :3001 reinicia ou muda de dono, tsc com erro estranho, fila parada. Use quando algo "deveria funcionar" localmente e não funciona.
---

Confira a causa mais barata primeiro. Não edite `.env` (o guard bloqueia): diga ao usuário qual variável mudar.

| Sintoma | Causa provável | Confira / faça |
|---|---|---|
| "E-mail enviado" no log, nada chega | `SMTP_HOST` vazio: o worker loga e não envia (`smtp-email.provider.ts`) | `.env` do usuário: `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`. O `.env.example` traz `MAIL_HOST/MAIL_PASS`, que o código **não lê** |
| Quer testar e-mail sem provedor | Mailpit local | `docker run -d --name mailpit -p 1025:1025 -p 8025:8025 axllent/mailpit` (depois `docker start mailpit`); `SMTP_HOST=localhost SMTP_PORT=1025`; caixa em http://localhost:8025 |
| "Login não manda e-mail" | Não deveria sempre mandar | Só manda se a conta não confirmou o e-mail (link, no máx. 1 a cada 5 min) ou em IP/dispositivo novo |
| E-mail configurado e ainda não sai | Fila parada | Redis no ar? fila `email-outbound` |
| `:3001` reinicia em loop ou mudou de dono | `nest start --watch` em loop; outra sessão reiniciou o servidor | Para testar telas: build único + `node dist/src/main`. Veja quem usa a porta antes de matar |
| `tsc` do frontend com erro de tipo sem sentido | `.next/` com tipos gerados velhos | apagar `packages/frontend/.next` |
| `TS1002`/sintaxe dentro de `node_modules` | Cache do Yarn truncado | skill `teste-leve`, seção "Erros que enganam" |
| `engine "node" is incompatible` | Node fora do 22.x | `nvm use`; skill `teste-leve` |
| Tipos do Prisma não existem | Client não gerado | `yarn --cwd packages/backend prisma:generate` |
| `next dev` 500 em worktree | Turbopack + junction | skill `worktree-leve` |

Health do backend: `http://127.0.0.1:3001/api/v1/status`. Compose: `docker compose config -q` e `docker compose ps`.
Várias sessões dividem o checkout: antes de culpar o código, `git log -5` e `git reflog -8`.
