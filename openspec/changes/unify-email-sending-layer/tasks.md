Comandos `yarn` rodam no Windows (ver `CLAUDE.md` da raiz); a partir do WSL use
`cmd.exe /c "cd /d <caminho> && yarn ..."`. Rodar `yarn --cwd packages/backend prisma:generate` não é necessário
neste change (sem migration). Nenhum segredo/credencial de provedor de e-mail real entra em teste, log ou PR.

## 1. Extrair a conexão Redis do BullMQ para um módulo compartilhado (backend)

- [ ] 1.1 Antes de mexer, rodar a suíte de `campaigns` e `automation` (incluindo as filas `campaign-runs` e
      `sales-post-dispatch`) e guardar o resultado como baseline. Verificar com
      `yarn --cwd packages/backend test --testPathPattern="campaigns|automation"` passando
- [ ] 1.2 Criar `packages/backend/src/modules/shared/queue/queue.module.ts` com o `BullModule.forRootAsync` movido
      de `campaigns.module.ts:21-31` (mesmo `useFactory`, mesma leitura de `REDIS_URL`, mesmo
      `maxRetriesPerRequest: null`), exportando `BullModule`. Verificar com
      `yarn --cwd packages/backend type-check`
- [ ] 1.3 Em `campaigns.module.ts`, trocar o `BullModule.forRootAsync(...)` inline pelo import de `QueueModule`,
      mantendo `BullModule.registerQueue({ name: 'campaign-runs' })`. Em `automation.module.ts`, acrescentar
      `QueueModule` aos `imports`, mantendo `BullModule.registerQueue({ name: 'sales-post-dispatch' })` como está.
      Verificar com `yarn --cwd packages/backend test --testPathPattern="campaigns|automation" && yarn --cwd packages/backend type-check`
- [ ] 1.4 Comparar o resultado da suíte de `campaigns`/`automation` com o baseline de 1.1: nenhum teste que passava
      antes pode falhar agora. Verificar com `yarn --cwd packages/backend test --testPathPattern="campaigns|automation"`

## 2. Interface `EmailProvider` e registro (backend)

- [ ] 2.1 Escrever `email-provider.registry.spec.ts` (mesma estrutura de
      `marketplace/marketplace-provider.registry.spec.ts`): resolve por nome com um provider registrado; lança
      `NotImplementedException` para nome não registrado; lança erro claro no `onModuleInit` quando dois providers
      declaram o mesmo `name`. Verificar com
      `yarn --cwd packages/backend test --testPathPattern=email-provider.registry` falhando por as classes ainda
      não existirem
- [ ] 2.2 Criar `shared/mail/interfaces/email-provider.interface.ts` (`EmailProvider`, `EmailMessage`,
      `EmailSendResult`, `EmailFlow`, shape de `design.md`), `shared/mail/email-provider.tokens.ts` (token
      `EMAIL_PROVIDERS`) e `shared/mail/email-provider.registry.ts`. Verificar com
      `yarn --cwd packages/backend test --testPathPattern=email-provider.registry && yarn --cwd packages/backend type-check`
- [ ] 2.3 Em `config/env.schema.ts`, acrescentar `EMAIL_PROVIDER: z.enum(['smtp']).default('smtp')`; documentar em
      `.env.example`/`docs/ENVIRONMENT_VARIABLES.md`. Verificar com
      `yarn --cwd packages/backend test --testPathPattern=env.schema`

## 3. `SmtpEmailProvider` sem mudar comportamento do SMTP atual (backend)

- [ ] 3.1 Mover os testes de `mail.service.spec.ts` que cobrem `onModuleInit` (validações de `SMTP_HOST`/
      `MAIL_FROM` em produção) e o envio (`sendMail`/`transporter.sendMail`) para
      `providers/smtp-email.provider.spec.ts`, apontando para a classe `SmtpEmailProvider` que ainda não existe.
      Verificar com `yarn --cwd packages/backend test --testPathPattern=smtp-email.provider` falhando por a classe
      não existir
- [ ] 3.2 Criar `shared/mail/providers/smtp-email.provider.ts` implementando `EmailProvider`, com o
      `onModuleInit`/`createTransport` movidos de `mail.service.ts:14-50` sem alterar nenhuma validação existente;
      `send(message)` chama `transporter.sendMail({ from, to: message.to, subject: message.subject,
      html: message.html, text: message.text, headers: message.headers, messageId: <gerado> })` e retorna
      `{ providerMessageId }`; sem `transporter` configurado, resolve sem lançar. Verificar com
      `yarn --cwd packages/backend test --testPathPattern=smtp-email.provider && yarn --cwd packages/backend type-check`
- [ ] 3.3 Escrever `pii/hash-recipient.spec.ts`: mesmo e-mail (variando maiúsculas/espaços) sempre produz o mesmo
      hash; e-mails diferentes produzem hashes diferentes; a saída nunca contém o `@` nem parte literal do
      endereço. Verificar com `yarn --cwd packages/backend test --testPathPattern=hash-recipient` falhando por a
      função não existir, depois `shared/mail/pii/hash-recipient.ts` implementada. Verificar com
      `yarn --cwd packages/backend test --testPathPattern=hash-recipient`

## 4. Fila `email-outbound`, idempotência e retry (backend)

- [ ] 4.1 Escrever `queue/email-outbound-queue.service.spec.ts`: `enqueue(data)` chama `queue.add` com `jobId`
      determinístico no formato `<type>:<userId ou "anon:"+hash>:<dedupeKey>` (um caso por `EmailType` da lista de
      `design.md`) e com `attempts`/`backoff`/`removeOnComplete`/`removeOnFail` definidos; chamar `enqueue` duas
      vezes com os mesmos `type`/`userId`/`dedupeKey` produz o mesmo `jobId`. Verificar com
      `yarn --cwd packages/backend test --testPathPattern=email-outbound-queue` falhando por a classe não existir
- [ ] 4.2 Implementar `queue/email-outbound-queue.service.ts` (`EmailJobData`, `jobId` conforme 4.1). Verificar com
      `yarn --cwd packages/backend test --testPathPattern=email-outbound-queue && yarn --cwd packages/backend type-check`
- [ ] 4.3 Escrever `queue/email-outbound.processor.spec.ts` cobrindo os cenários do spec: resolve o `EmailProvider`
      pelo registro e chama `send` com `html`+`text`+`Message-ID`; `flow: "marketing"` inclui `List-Unsubscribe`/
      `List-Unsubscribe-Post`, `flow: "transactional"` não inclui nenhum dos dois; erro transitório do provider faz
      o job seguir para retry (não lança `UnrecoverableError`); destinatário com formato inválido lança
      `UnrecoverableError` (dublê de provider não chegando a ser chamado); nenhuma chamada ao logger (capturado com
      `jest.spyOn`) contém o endereço completo, o assunto literal ou o `html`/`text` da mensagem, em sucesso e em
      falha. Verificar com `yarn --cwd packages/backend test --testPathPattern=email-outbound.processor` falhando
      por a classe não existir
- [ ] 4.4 Implementar `queue/email-outbound.processor.ts` (`@Processor('email-outbound')`, `attempts: 5`,
      `backoff: { type: 'exponential', delay: 10_000 }` configurados no `enqueue`; validação de formato de
      destinatário + `UnrecoverableError` para endereço inválido; montagem dos cabeçalhos por `flow`; logs só com
      `jobId`/`type`/`hashRecipient(to)`). Verificar com
      `yarn --cwd packages/backend test --testPathPattern=email-outbound.processor && yarn --cwd packages/backend type-check`

## 5. `MailService` passa a enfileirar, sem mudar a API pública (backend)

- [ ] 5.1 Antes de mexer, rodar a suíte de `auth`, `support`, `legal`, `health` (status-subscription) e
      `telegram-bot` e guardar como baseline. Verificar com
      `yarn --cwd packages/backend test --testPathPattern="auth|support|legal|status-subscription|telegram-bot"`
      passando
- [ ] 5.2 Escrever em `mail.service.spec.ts` os cenários de orquestração: cada método público (lista completa em
      `design.md`) chama `EmailOutboundQueueService.enqueue` com `type`/`flow: "transactional"`/`dedupeKey`
      corretos e nunca lança quando `enqueue` rejeita (dublê de fila lançando erro). Verificar com
      `yarn --cwd packages/backend test --testPathPattern=mail.service` falhando pelos cenários novos
- [ ] 5.3 Reescrever `mail.service.ts`: cada método monta `EmailJobData` (mantendo o mesmo HTML/texto gerado hoje,
      acrescentando uma versão texto simples) e chama `queueService.enqueue` dentro de `try/catch` que só loga em
      caso de falha; `sendMail` genérico interno (não mais exportado como estava, se nenhum teste externo depende
      dele diretamente — conferir) fica só como helper de montagem. Não mudar a assinatura pública de nenhum método
      nem o texto HTML gerado. Verificar com
      `yarn --cwd packages/backend test --testPathPattern=mail.service && yarn --cwd packages/backend type-check`
- [ ] 5.4 Criar/ajustar `mail.module.ts`: importar `QueueModule`, registrar
      `BullModule.registerQueue({ name: 'email-outbound' })`, prover `SmtpEmailProvider` sob `EMAIL_PROVIDERS`,
      `EmailProviderRegistry`, `EmailOutboundQueueService`, `EmailOutboundProcessor`. Verificar com
      `yarn --cwd packages/backend test --testPathPattern=mail.module && yarn --cwd packages/backend type-check`
- [ ] 5.5 Rodar a suíte completa de `auth`, `support`, `legal`, `status-subscription` e `telegram-bot` e comparar
      com o baseline de 5.1: nenhum teste que passava antes pode falhar agora (chamadores não mudam de
      comportamento observável). Verificar com
      `yarn --cwd packages/backend test --testPathPattern="auth|support|legal|status-subscription|telegram-bot"`

## 6. Fechamento (backend)

- [ ] 6.1 Rodar a suíte inteira, tipos e lint sem `--fix`. Verificar com
      `yarn --cwd packages/backend test && yarn --cwd packages/backend type-check && yarn --cwd packages/backend lint:check`
- [ ] 6.2 Conferir manualmente, lendo o diff final, que nenhuma chamada de `logger.*` em `shared/mail/**` recebe
      `to`, `subject`, `html` ou `text` como argumento direto ou interpolado — só `jobId`, `type` e
      `hashRecipient(...)`. Verificar com uma busca (`grep -rn "logger\.\(log\|warn\|error\)" packages/backend/src/modules/shared/mail`)
      revisada manualmente, sem achado que viole a regra

## Workflow follow-up

Depois deste change, revisitar #90 (fechar se os cenários cobertos aqui satisfizerem seus critérios, sem duplicar
teste) e observar o efeito em #95 (ver nota em `proposal.md`, Impact). A implementação do adapter de #161 (fora de
escopo aqui) deve referenciar `EmailProvider`/`EmailProviderRegistry` deste change para o shape da interface, só
acrescentando o novo valor ao enum `EMAIL_PROVIDER` e a nova classe — sem reabrir o registro nem o worker.
