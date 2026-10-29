## ADDED Requirements

### Requirement: SMTP_SECURE tem parse booleano estrito
`validateEnv` (`config/env.schema.ts`) SHALL converter `SMTP_SECURE` com o mapa fixo `"true"`/`"1"` para `true` e
`"false"`/`"0"` para `false` (sem diferenciar maiúsculas de minúsculas e ignorando espaços nas pontas), SHALL tratar
valor ausente ou vazio como não definido e SHALL rejeitar qualquer outro valor com erro que cita o **nome** da variável
e os valores aceitos. `SMTP_SECURE` SHALL NOT usar `z.coerce.boolean()`.

#### Scenario: "false" vira false
- **WHEN** `validateEnv` recebe `SMTP_SECURE="false"` (e `"0"`)
- **THEN** o resultado tem `SMTP_SECURE === false`

#### Scenario: "true" vira true
- **WHEN** `validateEnv` recebe `SMTP_SECURE="true"` (e `"1"`, `"TRUE"`)
- **THEN** o resultado tem `SMTP_SECURE === true`

#### Scenario: ausente ou vazio fica não definido
- **WHEN** `validateEnv` recebe `SMTP_SECURE` ausente e, em outra chamada, `SMTP_SECURE=""`
- **THEN** nenhuma das duas lança erro e o resultado tem `SMTP_SECURE === undefined`

#### Scenario: valor inválido é rejeitado com mensagem clara
- **WHEN** `validateEnv` recebe `SMTP_SECURE="talvez"` (e `"yes"`)
- **THEN** lança `Error` cuja mensagem contém `SMTP_SECURE` e os valores aceitos (`true`, `false`, `1`, `0`)

#### Scenario: o transporte recebe o booleano certo
- **WHEN** `MailService.onModuleInit` roda com `SMTP_HOST` definido e `SMTP_SECURE=false` vindo de `validateEnv`
- **THEN** `nodemailer.createTransport` é chamado com `secure: false`

### Requirement: Produção sem e-mail utilizável gera erro alto no log, sem impedir a subida
Com `NODE_ENV=production`, `MailService.onModuleInit` SHALL registrar `error` (só nomes de variáveis) se `SMTP_HOST`
estiver vazio ou `MAIL_FROM` ausente ou do domínio `example.com`, sem falhar a subida nem exigir essas variáveis no
`validateEnv`. Opção B de `design.md`, pendente de confirmação do dono.

#### Scenario: produção sem SMTP_HOST
- **WHEN** `MailService.onModuleInit` roda com `NODE_ENV=production` e sem `SMTP_HOST`
- **THEN** `Logger.error` é chamado com mensagem contendo `SMTP_HOST` e a inicialização termina sem lançar erro, com `sendMail` apenas registrando em log

#### Scenario: produção com remetente de exemplo
- **WHEN** `MailService.onModuleInit` roda com `NODE_ENV=production`, `SMTP_HOST` definido e `MAIL_FROM` ausente (ou `no-reply@example.com`)
- **THEN** `Logger.error` é chamado com mensagem contendo `MAIL_FROM` e a inicialização termina sem lançar erro

#### Scenario: produção bem configurada não gera erro
- **WHEN** `MailService.onModuleInit` roda com `NODE_ENV=production`, `SMTP_HOST` definido e `MAIL_FROM=no-reply@seudominio.com.br`
- **THEN** `Logger.error` não é chamado

#### Scenario: desenvolvimento mantém o comportamento atual
- **WHEN** `MailService.onModuleInit` roda com `NODE_ENV=development` e sem `SMTP_HOST`
- **THEN** só `Logger.warn` é chamado e `Logger.error` não

#### Scenario: o schema não passa a exigir e-mail em produção
- **WHEN** `validateEnv` recebe `NODE_ENV=production` sem nenhuma variável `SMTP_*` nem `MAIL_FROM` (e com as demais obrigatórias válidas)
- **THEN** nenhuma issue citando `SMTP_` ou `MAIL_FROM` é reportada

### Requirement: Um único conjunto de variáveis de e-mail nos exemplos, no compose e na documentação
Os quatro `.env*.example` SHALL ter o bloco de e-mail só com `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`,
`SMTP_PASSWORD` e `MAIL_FROM`, cada nome uma vez e sem segredo real, e SHALL NOT conter `MAIL_HOST`, `MAIL_PORT`,
`MAIL_USER`, `MAIL_PASS` nem `MAIL_SECURE`. O `docker-compose.prod.yml` SHALL repassar essas seis variáveis ao
`backend` sem torná-las obrigatórias (`SMTP_PORT` com padrão `587`, pois o schema rejeita `""`).

#### Scenario: nenhuma variável MAIL_* ignorada
- **WHEN** se executa `grep -rnE "MAIL_(HOST|PORT|USER|PASS|SECURE)" .env.example .env.production.example packages/backend/.env.example packages/backend/.env.docker.example docker-compose.yml docker-compose.prod.yml docs`
- **THEN** não há resultado

#### Scenario: cada exemplo tem o conjunto completo, sem duplicata
- **WHEN** se executa `for f in .env.example .env.production.example packages/backend/.env.example packages/backend/.env.docker.example; do grep -cE "^(SMTP_HOST|SMTP_PORT|SMTP_SECURE|SMTP_USER|SMTP_PASSWORD|MAIL_FROM)=" $f; done`
- **THEN** imprime `6` quatro vezes

#### Scenario: compose de produção repassa o SMTP
- **WHEN** se executa `docker compose -f docker-compose.prod.yml config` com `SMTP_HOST` e `MAIL_FROM` definidos no ambiente (valores sintéticos)
- **THEN** `services.backend.environment` mostra `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` e `MAIL_FROM`, com `SMTP_PORT` igual a `587` quando não definida, e sem as demais definidas o comando não sai com erro por causa delas

#### Scenario: exemplos não trazem segredo real
- **WHEN** se inspecionam os valores de `SMTP_USER`, `SMTP_PASSWORD` e `SMTP_HOST` nos quatro exemplos
- **THEN** estão vazios ou são claramente fictícios (`seu-dominio.com`, `smtp.seuservidor.com`)

### Requirement: Documentação das variáveis de e-mail
`docs/ENVIRONMENT_VARIABLES.md` SHALL documentar `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`,
`SMTP_PASSWORD` e `MAIL_FROM` com descrição, padrão e o que acontece quando faltam, indicando quais são esperadas em
produção (`SMTP_HOST` e `MAIL_FROM`, mais `SMTP_USER`/`SMTP_PASSWORD` se o servidor exigir autenticação), os valores
aceitos por `SMTP_SECURE` e que, sem SMTP em produção, o backend sobe mas registra erro e não envia e-mails.

#### Scenario: cada variável está documentada
- **WHEN** se executa `for v in SMTP_HOST SMTP_PORT SMTP_SECURE SMTP_USER SMTP_PASSWORD MAIL_FROM; do grep -c "\`$v\`" docs/ENVIRONMENT_VARIABLES.md; done`
- **THEN** cada contagem é maior ou igual a 1

#### Scenario: documentação não cita variáveis ignoradas
- **WHEN** se executa `grep -nE "MAIL_(HOST|PORT|USER|PASS|SECURE)" docs/ENVIRONMENT_VARIABLES.md docs/DEPLOY.md`
- **THEN** não há resultado
