## Context

`MailService` hoje é, ao mesmo tempo, a API pública usada pelos módulos (`sendPasswordResetEmail`, etc.) e o
transporte SMTP (`nodemailer`) acoplado. Precisamos separar os dois sem mudar a API pública (os chamadores não podem
mudar), encaixar um registro de provider extensível para a decisão pendente de #161, mover o envio para uma fila
BullMQ e extrair a conexão Redis — hoje dentro de `campaigns.module.ts` — para um módulo compartilhado sem quebrar
`campaign-runs` nem `sales-post-dispatch`.

## Decisions

### Shape de `EmailProvider`

```ts
// shared/mail/interfaces/email-provider.interface.ts
export type EmailFlow = 'transactional' | 'marketing';

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string; // gerado a partir do html (ver abaixo), nunca omitido
  flow: EmailFlow;
  /** Cabeçalhos extras já prontos (ex.: List-Unsubscribe); o provider só repassa, não decide regra de negócio. */
  headers?: Record<string, string>;
}

export interface EmailSendResult {
  /** Id de mensagem do provider, se houver (Message-ID do SMTP, id da API do provedor futuro). Não é dado pessoal. */
  providerMessageId?: string;
}

export interface EmailProvider {
  /** Nome estável usado pelo registro e por `EMAIL_PROVIDER` (ex.: "smtp"). */
  readonly name: string;
  send(message: EmailMessage): Promise<EmailSendResult>;
}
```

- **`EmailMessage` nunca carrega `userId`/tipo/`jobId`** — isso é responsabilidade da fila (`EmailJobData`, abaixo),
  não do provider. O provider só sabe enviar uma mensagem pronta; não decide fluxo nem idempotência. Mesma separação
  de responsabilidade que `PaymentProvider` tem em relação a `PaymentsService` na change de Stripe.
- **`SmtpEmailProvider`** (`providers/smtp-email.provider.ts`) move o `nodemailer.createTransport`/`onModuleInit` de
  `mail.service.ts` linha por linha (incluindo as duas validações de produção — `SMTP_HOST` ausente e
  `MAIL_FROM`/domínio de exemplo — já cobertas por `mail.service.spec.ts`; os testes migram junto, apontando para a
  classe nova). `send()` chama `transporter.sendMail({ from, to, subject, html, text, headers, messageId })`; sem
  `transporter` configurado, `send()` resolve sem lançar (mesmo comportamento de "só loga" de hoje, mas o log fica
  no worker, não aqui — ver PII-safe logging).
- **`EmailProviderRegistry`** (`email-provider.registry.ts`), mesma estrutura de
  `marketplace/marketplace-provider.registry.ts`: recebe a lista de providers injetados (token `EMAIL_PROVIDERS`),
  indexa por `name` no `onModuleInit`, lança erro de boot em nome duplicado e `NotImplementedException` em
  `resolve(name)` para nome não registrado. `MailModule` registra `[SmtpEmailProvider]` sob `EMAIL_PROVIDERS`.
- **Ponto de extensão para #161**: nova env `EMAIL_PROVIDER` (`config/env.schema.ts`,
  `z.enum(['smtp']).default('smtp')`). O worker resolve `registry.resolve(configService.get('EMAIL_PROVIDER'))` uma
  vez. Quando o dono decidir o provedor em #161, uma change futura (a) acrescenta o valor ao enum do Zod, (b)
  implementa `<Provedor>EmailProvider` e (c) registra em `EMAIL_PROVIDERS` — sem tocar na interface, no registro nem
  no worker. Isso espelha a decisão em `add-stripe-payment-provider` de deixar moeda/valor como parâmetro em vez de
  presumidos: aqui, "qual provider" fica parametrizado por env + registro, não hardcoded, mas só um provider real
  existe até #161 decidir.

### Fila `email-outbound` e `EmailJobData`

```ts
// shared/mail/queue/email-outbound-queue.service.ts
export type EmailType =
  | 'auth.new-device-login'
  | 'auth.password-reset'
  | 'auth.password-changed'
  | 'support.ticket-created'
  | 'support.ticket-updated'
  | 'legal.terms-updated'
  | 'status.subscription-confirmation'
  | 'status.subscription-confirmed'
  | 'status.update'
  | 'telegram.link-code';

export interface EmailJobData {
  type: EmailType;
  flow: EmailFlow;
  to: string; // só existe em Redis (job data) e dentro do worker; nunca entra em log
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
  /** Usado para compor o jobId; cai no hash do destinatário quando não há (ex.: e-mail digitado por anônimo). */
  userId?: string;
  /** Diferencia o mesmo tipo+usuário em instâncias distintas (ticket id, token de reset, data do incidente, etc.). */
  dedupeKey: string;
}
```

- **`jobId` determinístico**: `` `${type}:${userId ?? 'anon:' + hashRecipient(to)}:${dedupeKey}` ``. Exemplos:
  `auth.password-reset:<userId>:<tokenHash-curto>` (o próprio hash do token de reset, já gerado em
  `auth.service.ts`, serve de `dedupeKey` — cada pedido de reset gera um token novo, então jobs de pedidos
  diferentes não colidem; reexecutar o *mesmo* pedido, mesmo token, usa o mesmo `jobId`);
  `support.ticket-created:<userId>:<ticketId>`; `status.update:<subscriberId>:<incidentId>`;
  `legal.terms-updated:<userId>:<termsVersion>`. Cada chamador de `MailService` já tem a chave natural disponível
  (id da entidade ou token) — nenhum precisa gerar uma nova.
  Garantia: BullMQ recusa adicionar um `jobId` que já está `waiting`/`active`/`delayed`/`prioritized` na fila (um
  segundo `queue.add` com o mesmo id é ignorado, mesmo payload ou não); isso cobre reexecução de lote enquanto o job
  anterior ainda não foi processado. Depois de `completed`/`failed` com `removeOnComplete`/`removeOnFail`, o mesmo
  `jobId` pode voltar a ser aceito — aceito como limitação (ver proposal.md, "registro durável" fica para a issue de
  registro de entrega).
- **Retry**: `attempts: 5`, `backoff: { type: 'exponential', delay: 10_000 }` (mesmo padrão de
  `SalesPostDispatchQueueService`, que usa `attempts: 3`/`delay: 5000` para republicação social; e-mail usa mais
  tentativas por ser mais barato de retentar e mais sensível a perda — número exato não é um requisito do spec,
  fica documentado aqui para quem implementar). `removeOnComplete: { count: 200 }`,
  `removeOnFail: { count: 200 }`.
- **Falha permanente vs transitória**: o `EmailOutboundProcessor` valida o formato do endereço (regex simples,
  RFC 5322 "bom o suficiente", já que validação completa de e-mail não é objetivo deste change) antes de chamar
  `provider.send`; endereço mal formado lança `UnrecoverableError` do BullMQ (biblioteca já oferece essa classe —
  job vai direto para `failed` sem consumir as 5 tentativas). Qualquer outro erro (timeout de conexão SMTP, recusa
  temporária do servidor) é uma exceção comum, e o BullMQ aplica o backoff normalmente.
- **`MailService` nunca lança**: cada método público (`sendPasswordResetEmail`, etc.) monta `EmailJobData` e chama
  `EmailOutboundQueueService.enqueue(...)` dentro de um `try/catch` interno; falha ao enfileirar (ex.: Redis fora do
  ar) só loga (`hashRecipient`, nunca o endereço) e resolve a Promise normalmente — preserva o contrato
  "fire-and-forget" que os chamadores sem `try/catch` (`support.service.ts`, `legal.service.ts`,
  `status-subscription.service.ts`) já assumem hoje.

### PII-safe logging

```ts
// shared/mail/pii/hash-recipient.ts
export function hashRecipient(email: string): string {
  return createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 12);
}
```

- Todo `logger.log`/`warn`/`error` em `MailService`, `EmailOutboundQueueService` e `EmailOutboundProcessor` usa
  `jobId`, `type` e `hashRecipient(to)` — nunca `to`, `subject`, `html`/`text` nem qualquer cabeçalho que carregue
  dado pessoal. Teste dedicado (`email-outbound.processor.spec.ts` e `mail.service.spec.ts`) captura todas as
  chamadas do logger (`jest.spyOn` nos três métodos) para um conjunto de e-mails de teste e garante, via
  `expect(...).not.toContain(...)`, que nenhuma chamada contém o endereço literal, o assunto literal nem qualquer
  trecho do `html`/`text`.

### `transactional` vs `marketing`

- Hoje todo método de `MailService` enfileira `flow: 'transactional'` — não existe e-mail de marketing ainda (fora
  de escopo, ver proposal.md). O `EmailOutboundProcessor`, antes de chamar `provider.send`, monta os cabeçalhos:
  - `flow === 'marketing'` → acrescenta `List-Unsubscribe` (mailto/link, valor virá de #161 quando houver link de
    descadastro real — até lá, o spec cobre a *presença* do cabeçalho com um placeholder determinístico, não o
    conteúdo final) e `List-Unsubscribe-Post: List-Unsubscribe=One-Click`.
  - `flow === 'transactional'` → nenhum dos dois cabeçalhos é adicionado.
  - `Message-ID` é sempre gerado (por `SmtpEmailProvider`, usando o id do job como parte do valor, para
    rastreabilidade sem expor dado pessoal).

## Shared BullMQ connection module

- Novo `packages/backend/src/modules/shared/queue/queue.module.ts`:
  ```ts
  @Module({
    imports: [
      BullModule.forRootAsync({
        imports: [ConfigModule],
        inject: [ConfigService],
        useFactory: (configService: ConfigService) => ({
          connection: {
            url: configService.get<string>('REDIS_URL') || 'redis://localhost:6379',
            maxRetriesPerRequest: null,
          },
        }),
      }),
    ],
    exports: [BullModule],
  })
  export class QueueModule {}
  ```
  (conteúdo idêntico ao `BullModule.forRootAsync` hoje em `campaigns.module.ts:21-31`, só movido).
- `campaigns.module.ts` troca o `BullModule.forRootAsync(...)` por `QueueModule` na lista de `imports` e mantém
  `BullModule.registerQueue({ name: 'campaign-runs' })` como está.
- `automation.module.ts` acrescenta `QueueModule` aos `imports` (hoje não importa nada relacionado a conexão — só
  funciona porque `CampaignsModule` já registra a conexão globalmente antes; com a extração, cada módulo que usa
  fila importa `QueueModule` explicitamente, removendo a dependência implícita de ordem/presença de
  `CampaignsModule`). Mantém `BullModule.registerQueue({ name: 'sales-post-dispatch' })` como está.
- `MailModule` (novo) importa `QueueModule` e `BullModule.registerQueue({ name: 'email-outbound' })`.
- **Por que isso não quebra nada**: `BullModule.forRootAsync` registra um módulo dinâmico global de conexão; não
  importa duas vezes (NestJS deduplica módulos dinâmicos com a mesma assinatura) nem depende de qual módulo de
  feature o declarou primeiro — hoje já funciona com `AutomationModule` importado antes de `CampaignsModule` em
  `app.module.ts` (linhas 96/101), exatamente a situação que comprova isso. A extração só torna explícita uma
  dependência que já existia de fato.

## Risks / Trade-offs

- [Mover o `BullModule.forRootAsync` de `campaigns.module.ts` pode, por engano, duplicar a configuração ou deixar
  `automation.module.ts` sem conexão se o import for esquecido] -> mitigado com o passo de `tasks.md` que roda a
  suíte completa de `campaign-runs` e `sales-post-dispatch` antes e depois da extração, não só a suíte de e-mail.
- [`jobId` determinístico depende de cada chamador ter uma chave natural estável (`dedupeKey`); se um chamador
  futuro não tiver uma boa chave, pode gerar colisão indevida ou, pior, usar algo instável tipo `Date.now()`] ->
  mitigado documentando a convenção aqui e cobrindo no spec um teste por tipo de e-mail existente, não um teste
  genérico só.
- [BullMQ só impede duplicata enquanto o job está pendente/ativo; depois de `completed`/`failed` com
  `removeOnComplete`/`removeOnFail`, o mesmo `jobId` pode ser reenfileirado e reenviado] -> aceito e documentado em
  proposal.md como limitação que o "registro de entrega" (issue futura) resolve com um ledger durável; não é
  escondido como se já estivesse coberto.
- [Começar a enfileirar em vez de enviar síncrono muda o tempo de resposta observável de endpoints que hoje esperam
  o SMTP, como `forgot-password`] -> é a mudança desejada (contribui para #95), mas o teste de regressão precisa
  confirmar que o efeito principal (token gravado, ticket criado, assinatura registrada) continua acontecendo antes
  do enfileiramento, não depois — a ordem "grava efeito principal, depois enfileira e-mail" já é a ordem atual do
  código em todos os chamadores lidos.
