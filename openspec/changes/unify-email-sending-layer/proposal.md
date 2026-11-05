## Why

A issue #164 descreve o estado atual, verificado em `packages/backend/src/modules/shared/mail/mail.service.ts`:
`sendMail(to, subject, html)` (linhas 35-41) chama `transporter.sendMail` com `await` dentro da própria requisição,
sem fila, sem timeout, sem retry, sem `text`, sem `Message-ID` próprio e sem distinção entre e-mail transacional e
de marketing; quando o SMTP não está configurado, `:56` loga `to=${to}` (endereço completo, dado pessoal) no nível
`log`; `onModuleInit` (`:14-50`) cria o transporte sem pool nem timeouts. Hoje só existe essa implementação SMTP via
`nodemailer`; não há abstração de provedor.

A issue #164 lista #161 como dependência, mas só para **uma parte** do seu escopo: a segunda implementação de
`EmailProvider`, a do provedor com API oficial que o dono ainda não escolheu (issue #161, decisão em aberto sobre
provedor, domínio, remetentes, política de consentimento e quais planos têm envio em massa). O restante do escopo de
#164 — a interface `EmailProvider` em si, a implementação SMTP (que já existe, só precisa ser encapsulada atrás da
interface), a fila BullMQ `email-outbound`, retry com backoff exponencial, `jobId` determinístico para idempotência,
logs sem dado pessoal (hash do destinatário, nunca endereço/assunto/corpo em claro) e a distinção `transactional` vs
`marketing` (cabeçalhos `List-Unsubscribe`/`List-Unsubscribe-Post` só no fluxo `marketing`) — **não depende** de qual
provedor for escolhido em #161.

Este change aplica à decisão pendente de #161 o mesmo tratamento que `add-stripe-payment-provider` deu à moeda
pendente da issue #100: em vez de presumir a resposta, a decisão vira um parâmetro de extensão explícito. Lá, moeda e
valor passaram a ser argumentos de `PaymentProvider.createCheckout` em vez de constantes no adaptador. Aqui, a
identidade do provedor passa a ser resolvida por um registro (`EmailProviderRegistry`, mesmo padrão de
`MarketplaceProviderRegistry` e do `PaymentProviderRegistry` da change de Stripe) com **um único adapter real**
(`SmtpEmailProvider`, encapsulando o `nodemailer` já existente) e um ponto de extensão claramente marcado para o
adapter do provedor de #161 — sem inventar qual provedor será, sem construí-lo agora.

Já existe BullMQ no repositório, mas a conexão Redis vive dentro de um módulo de feature
(`BullModule.forRootAsync` em `packages/backend/src/modules/campaigns/campaigns.module.ts:21-31`, lido via
`REDIS_URL`, `maxRetriesPerRequest: null`), usada hoje pelas filas `campaign-runs` (mesmo módulo, `:32`) e
`sales-post-dispatch` (`packages/backend/src/modules/automation/automation.module.ts:37`, que só faz
`registerQueue` — funciona porque o `BullModule.forRootAsync` de `CampaignsModule` já registra a conexão para toda a
aplicação, independente da ordem de import em `app.module.ts`, onde `AutomationModule` é importado antes de
`CampaignsModule`, linhas 96 e 101). Uma fila de e-mail exige mover essa configuração de conexão para um módulo
compartilhado, como o próprio #164 pede, sem quebrar as duas filas existentes.

## What Changes

- **Interface `EmailProvider`** com um único método de envio de uma mensagem já pronta (destinatário, assunto,
  `html`, `text`, fluxo `transactional`/`marketing` e cabeçalhos extras), implementada por `SmtpEmailProvider`
  (encapsula o `nodemailer` atual, preservando `onModuleInit` — incluindo as validações de produção para `SMTP_HOST`
  e `MAIL_FROM` já existentes e cobertas por `mail.service.spec.ts`).
- **`EmailProviderRegistry`**, resolvendo por um nome de provedor vindo de env (`EMAIL_PROVIDER`, novo, com único
  valor aceito hoje: `"smtp"`, default `"smtp"`) — mesmo padrão de conflito/nome ausente de
  `MarketplaceProviderRegistry`. Isso é o ponto de extensão: quando #161 decidir o provedor, uma change futura
  acrescenta o novo adapter e o novo valor aceito no enum, sem alterar o registro nem a interface.
- **Fila BullMQ `email-outbound`** nova, com conexão Redis extraída de `CampaignsModule` para um módulo
  compartilhado novo (`shared/queue/`), reaproveitado por `CampaignsModule`, `AutomationModule` e o novo
  `MailModule`, sem mudar `connection`/`maxRetriesPerRequest` nem os nomes das filas existentes.
- **`MailService` passa a enfileirar em vez de enviar de forma síncrona**: cada método público existente
  (`sendPasswordResetEmail`, `sendNewDeviceLoginEmail`, `sendPasswordChangedEmail`, `sendSupportTicketCreatedEmail`,
  `sendSupportTicketUpdatedEmail`, `sendTermsUpdatedEmail`, `sendStatusSubscriptionConfirmedEmail`,
  `sendStatusSubscriptionConfirmationEmail`, `sendStatusUpdateEmail`, `sendTelegramLinkCodeEmail`) mantém a mesma
  assinatura e continua "fire-and-forget": nunca lança, mesmo se o Redis/enfileiramento falhar (só loga). Os
  chamadores atuais (`auth.service.ts:131,410,498`, `support.service.ts:57,114`, `legal.service.ts:57`,
  `status-subscription.service.ts:66,166`, `telegram-bot.service.ts:266` — linhas conferidas na leitura atual do
  código, divergem um pouco das citadas em #164, que cita `:387` em vez de `:410` para o reset de senha) continuam
  sem mudança de texto.
- **`jobId` determinístico** (`<tipo>:<userId-ou-hash-do-destinatário>:<entidade/período>`) para que retry do job ou
  reexecução de um lote não enfileire/reenvie o mesmo e-mail duas vezes.
- **Retry com backoff exponencial** no worker (`attempts`, `backoff: { type: 'exponential' }`, mesmo padrão de
  `SalesPostDispatchQueueService`), com falha permanente (endereço mal formado) marcada para não ser retentada
  (`UnrecoverableError` do BullMQ).
- **Logs sem dado pessoal**: o worker e o `MailService` logam `jobId`, tipo do e-mail e um hash (SHA-256, truncado)
  do destinatário — nunca o endereço completo, o assunto nem o corpo. Teste captura o logger e garante isso.
- **Distinção `transactional`/`marketing`**: todo e-mail enfileirado carrega um `flow`; o worker monta
  `List-Unsubscribe` e `List-Unsubscribe-Post: List-Unsubscribe=One-Click` só quando `flow === 'marketing'`. Hoje
  todos os métodos existentes de `MailService` são `transactional` (nenhum e-mail de marketing existe ainda); o
  `flow` fica no job data pronto para o primeiro e-mail de marketing futuro só declarar `flow: 'marketing'`.
  Remetente/subdomínio por fluxo continuam os valores únicos de hoje (`MAIL_FROM`) — a segmentação por subdomínio
  (`mail.`/`news.`) depende da decisão de domínio em #161 e não é inventada aqui.
- **Parte texto gerada junto do HTML** e `Message-ID` próprio por envio (gerado pelo `SmtpEmailProvider`, não
  depende de #161).
- **Modo sem configuração preservado**: sem `SMTP_HOST`, o worker loga (sem dado pessoal) e não envia — mesmo
  comportamento observável de hoje, só que a partir do worker em vez de dentro da requisição.

### Fora de escopo (explícito)

- **O adapter do provedor com API oficial de #161** (ex.: SES/Resend/Postmark/SendGrid/Mailgun — nome ainda não
  decidido pelo dono). Este change só prepara o ponto de extensão (`EmailProviderRegistry` + enum `EMAIL_PROVIDER`);
  não escolhe nem implementa esse adapter.
- **Domínio/subdomínio de envio e remetentes por tipo** (item 2 e 3 de #161) — continuam usando `MAIL_FROM` único
  até a decisão.
- **Política de consentimento, opt-in/opt-out e UI de preferências** (#166, #173).
- **Webhooks de evento e lista de supressão** (#167).
- **Capturador de e-mail em modo dev/CI e DNS (SPF/DKIM/DMARC)** (#163, devops).
- **Templates de conteúdo e i18n** (#165) — os métodos de `MailService` continuam montando o HTML/texto como hoje
  (strings inline), só passam a ser enfileirados.
- **Qualquer e-mail novo** (boas-vindas, avisos de limite, cobrança, marketing do canal do usuário) — são issues
  separadas que vão construir sobre esta camada depois que ela existir.
- **Registro durável de entrega/reexecução de lote com histórico** — mencionado em #164 como vivendo em "issue de
  registro de entrega" própria; aqui a idempotência cobre apenas retry do mesmo job via `jobId` determinístico
  dentro da janela de retenção do BullMQ (`removeOnComplete`/`removeOnFail`), não um ledger persistente em banco.
- **Não enviar para `User.isActive = false`**: fora de escopo aqui porque nenhum dos métodos atuais de
  `MailService` recebe `userId`/status do usuário — os chamadores já decidem isso antes de chamar (ex.:
  `status-subscription.service.ts` filtra por `confirmedAt: { not: null }`; `auth.service.ts` já checa
  `user.isActive` antes de alguns envios, mas não todos). Registrado como risco aceito em `design.md`; não é
  resolvido por este change para não inventar uma regra de negócio (quais e-mails são "de encerramento de conta" e
  por isso exceções) que depende de #161/#166.

## Capabilities

### New Capabilities
- `email-sending-layer`: interface `EmailProvider` com um adapter (`SmtpEmailProvider`), registro extensível por
  nome, fila BullMQ `email-outbound` com retry e idempotência por `jobId`, logs sem dado pessoal e distinção
  `transactional`/`marketing` nos cabeçalhos — sem presumir o provedor de #161.

### Modified Capabilities
(nenhuma — `openspec/specs/` ainda não tem capability de e-mail ou de fila compartilhada.)

## Impact

- **Arquivos**: `packages/backend/src/modules/shared/mail/` ganha `interfaces/email-provider.interface.ts`,
  `email-provider.registry.ts`, `email-provider.tokens.ts`, `providers/smtp-email.provider.ts` (lógica movida de
  `mail.service.ts`), `queue/email-outbound-queue.service.ts`, `queue/email-outbound.processor.ts`,
  `pii/hash-recipient.ts`; `mail.service.ts` passa a montar o job e enfileirar via
  `EmailOutboundQueueService` em vez de chamar o transporte diretamente; `mail.module.ts` registra o provider e o
  processor. Novo módulo compartilhado `packages/backend/src/modules/shared/queue/queue.module.ts` com o
  `BullModule.forRootAsync` extraído de `campaigns.module.ts`; `campaigns.module.ts` e `automation.module.ts` passam
  a importar esse módulo compartilhado em vez de declarar/depender implicitamente da conexão.
- **Env**: nova variável `EMAIL_PROVIDER` em `config/env.schema.ts` (`z.enum(['smtp']).default('smtp')`, documentada
  também em `.env.example`/`docs/ENVIRONMENT_VARIABLES.md`); nenhuma variável `SMTP_*`/`MAIL_FROM` muda de
  comportamento.
- **Sem migration**: nenhuma tabela nova; idempotência vive só no BullMQ (`jobId` + `removeOnComplete`/
  `removeOnFail`), não em `schema.prisma`.
- **Issues relacionadas citadas por #164** (verificadas nesta sessão, tracker pode estar desatualizado — ver nota
  abaixo):
  - **#90** (`[qa]` falha de SMTP derruba requisição / aborta envio em massa) — **aberta**; este change a endereça
    integralmente para os cinco pontos de entrada atuais, porque enfileirar e nunca lançar do `MailService` é
    exatamente o comportamento que #90 pede. `qa` deve fechar #90 depois de verificar os cenários deste spec, sem
    duplicar teste.
  - **#95** (`[security]` forgot-password vaza pelo tempo de resposta) — **aberta**; este change contribui para ela
    (responder antes de esperar o SMTP elimina a diferença de tempo causada pelo envio em si), mas não a fecha
    sozinho: #95 também cobre diferença de tempo vinda da consulta ao banco/hash de senha, fora do escopo de e-mail.
  - **#59** (timeout em chamadas HTTP externas) — **aberta**; fora de escopo direto deste change (SMTP via
    `nodemailer` não é uma chamada HTTP coberta por #59), mas o adapter do provedor de API de #161 (fora de escopo
    aqui) deveria usar o mecanismo de timeout de #59 quando for construído.
  - **#162** (`SMTP_SECURE` vira `true` com `"false"`) — **fechada**; já corrigida em `env.schema.ts` (preprocess
    com `z.enum(['true','false','1','0'])`), confirmado lendo o arquivo atual. Nada a fazer aqui.
  - **#163** (SPF/DKIM/DMARC, subdomínios, capturador de e-mail em dev) — **aberta**, mas é `devops` e
    explicitamente fora de escopo deste change (ver "Fora de escopo"); modo sem configuração continua preservado
    para não quebrar dev/CI sem capturador.
  - **#227** (`SMTP_PORT` vazio derruba a validação do ambiente) — issue segue **aberta** no tracker, mas o código
    atual de `env.schema.ts` já trata `SMTP_PORT` com `z.preprocess` (string vazia/só espaço vira `undefined` antes
    de validar o regex `/^[1-9]\d{0,4}$/`), ou seja, o bug descrito (`z.coerce.number().int().positive()` tratando
    `Number("")` como `0`) **já não existe no código** — mesmo padrão do caso #227→#162 que o relato desta tarefa já
    apontou. Este change não toca `SMTP_PORT`; registrar aqui só para quem for fechar #227 confirmar e atualizar o
    status da issue, sem reabrir trabalho.
- **Workflow**: `shared/queue` e `shared/mail` não são módulos sensíveis (`auth`/`payments`) por si só, mas a
  extração do `BullModule.forRootAsync` toca a inicialização de duas filas em produção
  (`campaign-runs`, `sales-post-dispatch`); `tasks.md` pede rodar a suíte completa dessas duas filas antes e depois
  da extração, não só a de e-mail.
