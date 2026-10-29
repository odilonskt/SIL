## Why

Issue #162. Quem segue os exemplos de ambiente configura o SMTP e o e-mail nunca sai, sem nenhum aviso. Quem sente: o
operador (reset de senha, aviso de novo login e aviso de senha alterada não chegam) e o usuário final (fica sem como
recuperar a conta). Fatos conferidos na árvore de trabalho atual:

- `packages/backend/src/config/env.schema.ts:29` declara `SMTP_SECURE: z.coerce.boolean().optional()`. `coerce.boolean`
  usa `Boolean(valor)`, então a string `"false"` vira `true`. `mail.service.ts:25` repassa isso a
  `nodemailer.createTransport({ secure })`: com `SMTP_PORT=587` (padrão) o nodemailer tenta TLS implícito e a conexão
  tende a falhar (a confirmar contra um SMTP real). O `packages/backend/.env.example:86` traz exatamente
  `SMTP_SECURE="false"`.
- O código só lê `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` e `MAIL_FROM`
  (`mail.service.ts:14-29`, `env.schema.ts:27-32`). Os exemplos também definem `MAIL_HOST`, `MAIL_PORT`, `MAIL_USER`,
  `MAIL_PASS` e `MAIL_SECURE`, que nada lê: `packages/backend/.env.example:21-26`, `.env.example` da raiz `:56-61` e
  `packages/backend/.env.docker.example:23-29` (este último **só** tem `MAIL_*`, então quem usa Docker a partir dele
  não configura e-mail algum). `MAIL_FROM` é lido de fato e deve ficar.
- `packages/backend/.env.example` define `MAIL_FROM` duas vezes (`:21` e `:89`); o `.env.example` da raiz e o
  `.env.production.example` não têm nenhum `SMTP_*`.
- `docker-compose.prod.yml` (`backend.environment`, linhas 43-50) não repassa `SMTP_*` nem `MAIL_FROM` e o serviço
  não usa `env_file`: no compose de produção o SMTP **não tem como ser configurado**. O compose de desenvolvimento
  (`docker-compose.yml`) usa `env_file` e não menciona `MAIL_*`.
- `docs/ENVIRONMENT_VARIABLES.md` não lista nenhuma variável de e-mail (`SMTP_*` nem `MAIL_FROM`); `docs/DEPLOY.md:548`
  só diz "Configure SMTP para notificações".
- Sem `SMTP_HOST` o `MailService` só registra `warn` e finge enviar (`mail.service.ts:17-20,35-39`); `MAIL_FROM`
  ausente cai em `no-reply@example.com` (`:9,15`) sem aviso. Em produção, os dois casos são silenciosos para quem opera.

## What Changes

- `SMTP_SECURE` passa a ter parse booleano estrito: `"true"`/`"1"` viram `true`, `"false"`/`"0"` viram `false`, vazio
  é tratado como ausente e qualquer outro valor é rejeitado por `validateEnv` com mensagem que cita o nome da variável
  e os valores aceitos.
- Em `NODE_ENV=production`, SMTP ausente (`SMTP_HOST` vazio) ou `MAIL_FROM` ausente/no domínio `example.com` passa a
  gerar **erro alto no log na subida, sem impedir o boot** (decisão e alternativas em `design.md`; é uma decisão do
  dono, a confirmar antes de implementar). Fora de produção o comportamento atual (aviso de que só loga) permanece.
- Os `.env*.example` passam a usar só `SMTP_*` e `MAIL_FROM`; `MAIL_HOST`, `MAIL_PORT`, `MAIL_USER`, `MAIL_PASS` e
  `MAIL_SECURE` são removidos; `MAIL_FROM` deixa de ser duplicado; o `.env.example` da raiz, o
  `.env.production.example` e o `.env.docker.example` ganham o bloco `SMTP_*` + `MAIL_FROM`.
- `docker-compose.prod.yml` passa a repassar `SMTP_*` e `MAIL_FROM` ao backend (opcionais, sem `:?`, pois a decisão é
  não derrubar a subida).
- `docs/ENVIRONMENT_VARIABLES.md` documenta cada variável de e-mail, indicando o que é esperado em produção.
- Fora de escopo: provedor de e-mail com API e variáveis novas de envio (issue #161); DNS/SPF/DKIM/DMARC (issue
  devops separada); validar `SMTP_PORT` x `SMTP_SECURE` (465 x 587); mudar o texto dos e-mails.

## Capabilities

### New Capabilities
- `email-config`: parse estrito de `SMTP_SECURE`, aviso alto em produção sem SMTP ou com remetente de exemplo, e um
  único conjunto de variáveis de e-mail (`SMTP_*` + `MAIL_FROM`) nos exemplos, no compose de produção e na
  documentação.

### Modified Capabilities
<!-- nenhuma em `openspec/specs/` (não há spec de e-mail ou de configuração arquivada). -->

## Impact

- Backend: `packages/backend/src/config/env.schema.ts` (+ `env.schema.spec.ts`), `packages/backend/src/modules/shared/mail/mail.service.ts`
  (+ novo `mail.service.spec.ts`).
- Devops: `.env.example`, `packages/backend/.env.example`, `packages/backend/.env.docker.example`,
  `.env.production.example`, `docker-compose.prod.yml`, `docs/ENVIRONMENT_VARIABLES.md`.
- Sem migration, sem variável nova (todas já estão no schema). **Atenção, operação (mudança de semântica do
  `SMTP_SECURE`):** antes, qualquer string não vazia virava `true`, inclusive `"false"`. Agora:
  - `"false"` na porta 587 passa a STARTTLS, como o operador pretendia (era o caso quebrado);
  - **quem usa a porta 465 com `SMTP_SECURE="false"` hoje conecta com TLS implícito (por acaso) e passa a STARTTLS na
    465, o que falha: deve definir `SMTP_SECURE=true` antes do deploy** (task 3.3);
  - `yes`/`on`/`no`/`off` e outros valores fora de `true|false|1|0` passam a derrubar o boot na validação (antes
    viravam `true`);
  - vazio ou não definido não muda (continua sem `secure`, ou seja, `false` no `MailService`).
  Quem preencheu só `MAIL_*` nunca teve e-mail e precisa migrar para `SMTP_*`.
- **Coordenação com changes abertas (ler, não duplicar):**
  - `harden-credential-crypto-and-config` também edita `env.schema.ts` (adiciona um `superRefine` de produção:
    chave de cifra, `REDIS_URL`, `FRONTEND_URL`, `API_BASE_URL`, `CORS_ORIGINS`), cria `env.schema.spec.ts`, e edita
    `docker-compose.prod.yml` (`backend.environment`), os quatro `.env*.example` e `docs/ENVIRONMENT_VARIABLES.md`.
    **Não há conflito de requisito**: esta change não exige nenhuma variável nova em produção (SMTP não entra no
    `superRefine`; o aviso mora no `MailService`) e mexe só na linha do `SMTP_SECURE` no schema. Há sobreposição de
    arquivo: quem aplicar depois estende o `env.schema.spec.ts` já criado em vez de recriá-lo, e os blocos de e-mail
    dos exemplos e do compose são independentes dos blocos de CORS/cifra (sem linha em comum). Aplicar o grupo 2
    (devops) daqui depois do grupo 4 de `harden-credential-crypto-and-config`.
  - `fix-dev-environment` só tem `proposal.md` (sem specs nem tasks): reorganiza `.env`/`.env.docker`, ajusta os
    mesmos exemplos e edita `docs/ENVIRONMENT_VARIABLES.md`, sem tocar em e-mail. Esta change assume o nome final
    `packages/backend/.env.docker.example`/`.env.docker`; nenhum requisito em comum.
