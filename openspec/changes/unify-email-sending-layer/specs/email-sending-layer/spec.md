## ADDED Requirements

### Requirement: `MailService` nunca lança, mesmo com falha no envio ou no enfileiramento
Os métodos públicos de `MailService` SHALL continuar com a mesma assinatura de hoje e SHALL nunca propagar uma
exceção para quem os chama, independentemente de o provider de e-mail ou o enfileiramento falharem.

#### Scenario: Falha ao enfileirar não impede o efeito principal
- **WHEN** `support.create`, `support.respond`, `auth.changePassword`, `health.status-subscription.subscribe` (ou a
  confirmação) ou o envio em lote de `legal.service.ts`/`status-subscription.service.ts` são executados e o
  enfileiramento do e-mail falha (ex.: Redis indisponível)
- **THEN** a chamada ao `MailService` resolve sem lançar, e o efeito principal já gravado antes da chamada (chamado
  criado/atualizado, senha alterada, inscrição registrada) permanece no banco

#### Scenario: Chamador sem try/catch não quebra
- **WHEN** `support.service.ts:57`, `support.service.ts:114`, `legal.service.ts:57`,
  `status-subscription.service.ts:66` e `status-subscription.service.ts:166` chamam `MailService` sem envolver a
  chamada em `try/catch`
- **THEN** nenhum desses pontos lança, mesmo que o enfileiramento ou o envio falhem

### Requirement: Envio de e-mail é assíncrono via fila BullMQ `email-outbound`
`MailService` SHALL enfileirar cada e-mail na fila `email-outbound` em vez de enviar de forma síncrona dentro da
requisição; um `EmailOutboundProcessor` separado SHALL consumir a fila e chamar o `EmailProvider` resolvido.

#### Scenario: Chamada a `MailService` não espera o envio
- **WHEN** qualquer método público de `MailService` é chamado
- **THEN** a chamada retorna depois de enfileirar o job em `email-outbound`, sem aguardar o envio real pelo
  provider

### Requirement: `jobId` determinístico evita reenvio do mesmo e-mail
Cada job enfileirado em `email-outbound` SHALL ter um `jobId` determinístico, derivado do tipo de e-mail, do usuário
(ou hash do destinatário quando não houver usuário) e de uma chave da entidade/período que originou o envio; reter
ou reprocessar o mesmo job (mesmo `jobId`) enquanto ele ainda está pendente ou ativo SHALL NOT produzir um segundo
envio.

#### Scenario: Reexecução de lote não duplica envio
- **WHEN** o mesmo lote de e-mails (ex.: `legal.sendTermsUpdatedEmail` para os mesmos usuários, ou
  `status-subscription` notificando o mesmo incidente) é reprocessado enquanto os jobs da primeira execução ainda
  estão pendentes ou ativos na fila
- **THEN** os jobs com o mesmo `jobId` da primeira execução não são adicionados de novo à fila, e nenhum
  destinatário recebe o e-mail duas vezes por causa dessa reexecução

#### Scenario: Retry do mesmo job não reenvia além do esperado
- **WHEN** o worker falha ao processar um job de e-mail por um erro transitório e o BullMQ reagenda o mesmo job
  (mesmo `jobId`) pelo backoff configurado
- **THEN** o reprocessamento usa o mesmo `jobId`, nunca cria um job irmão com um `jobId` diferente para o mesmo
  envio

### Requirement: Falha transitória é retentada com backoff; falha permanente não é retentada
O worker de `email-outbound` SHALL retentar uma falha de envio transitória com backoff exponencial, até um número
máximo de tentativas, e SHALL marcar um erro permanente (endereço de destinatário mal formado) como falha definitiva
sem consumir o orçamento de tentativas.

#### Scenario: Falha transitória é retentada
- **WHEN** o `EmailProvider` lança um erro transitório (ex.: timeout/recusa temporária de conexão) ao processar um
  job
- **THEN** o BullMQ reagenda o job com backoff exponencial, até o número máximo de tentativas configurado

#### Scenario: Endereço mal formado não é retentado indefinidamente
- **WHEN** um job de `email-outbound` tem um destinatário com formato de e-mail inválido
- **THEN** o worker falha o job como erro permanente (sem reagendar pelas tentativas restantes) e o job aparece como
  `failed`, não em retry infinito

### Requirement: Nenhum log do envio de e-mail contém dado pessoal
Nenhuma chamada de log feita por `MailService`, pelo serviço de enfileiramento ou pelo worker de `email-outbound`,
em nenhum nível, SHALL conter o endereço de e-mail completo do destinatário, o assunto ou qualquer trecho do corpo
(`html`/`text`) da mensagem.

#### Scenario: Log de envio bem-sucedido não expõe dado pessoal
- **WHEN** um e-mail é enfileirado e processado com sucesso
- **THEN** nenhuma chamada ao logger, capturada por um teste, contém o endereço completo do destinatário, o assunto
  literal ou qualquer parte do `html`/`text` da mensagem — apenas `jobId`, tipo do e-mail e/ou um hash do
  destinatário

#### Scenario: Log de falha também não expõe dado pessoal
- **WHEN** o envio de um e-mail falha (transitória ou permanentemente) e o erro é logado
- **THEN** a mesma garantia do cenário anterior vale para os logs de erro

### Requirement: Cabeçalhos de descadastro só aparecem em e-mail de marketing
Todo e-mail enfileirado SHALL declarar um fluxo (`transactional` ou `marketing`); o worker SHALL incluir
`List-Unsubscribe` e `List-Unsubscribe-Post: List-Unsubscribe=One-Click` apenas quando o fluxo for `marketing`, e
SHALL NOT incluí-los quando o fluxo for `transactional`.

#### Scenario: E-mail transacional não tem cabeçalhos de descadastro
- **WHEN** um e-mail com `flow: "transactional"` é processado pelo worker (todos os métodos atuais de `MailService`
  usam este fluxo)
- **THEN** a mensagem enviada pelo `EmailProvider` não contém os cabeçalhos `List-Unsubscribe` nem
  `List-Unsubscribe-Post`

#### Scenario: E-mail de marketing tem os dois cabeçalhos
- **WHEN** um e-mail com `flow: "marketing"` é processado pelo worker
- **THEN** a mensagem enviada contém `List-Unsubscribe` e `List-Unsubscribe-Post: List-Unsubscribe=One-Click`

### Requirement: Toda mensagem enviada tem parte texto e `Message-ID` próprio
O `EmailProvider` SHALL enviar uma parte `text` junto de toda mensagem `html` e SHALL atribuir um `Message-ID`
próprio a cada envio.

#### Scenario: Mensagem enviada tem texto e HTML
- **WHEN** qualquer e-mail é processado com sucesso pelo worker
- **THEN** a chamada ao transporte subjacente inclui tanto `html` quanto `text`, e um `Message-ID` não vazio

### Requirement: `EmailProvider` é resolvido por um registro extensível, sem presumir o provedor de #161
O sistema SHALL expor uma interface `EmailProvider` e um registro que resolve a implementação ativa por um nome
configurado em variável de ambiente; SHALL existir hoje exatamente uma implementação real (`SmtpEmailProvider`,
encapsulando o `nodemailer` já usado); adicionar uma nova implementação (o provedor com API oficial que #161 vier a
decidir) SHALL ser possível sem alterar a interface, o registro ou o worker.

#### Scenario: Nome de provedor sem implementação registrada falha cedo
- **WHEN** a variável `EMAIL_PROVIDER` é configurada com um nome sem implementação registrada
- **THEN** o sistema recusa a resolução de forma explícita (erro claro na inicialização ou na primeira resolução),
  nunca caindo silenciosamente em outro provider

#### Scenario: Dois providers não podem registrar o mesmo nome
- **WHEN** duas implementações de `EmailProvider` declaram o mesmo `name`
- **THEN** a inicialização falha com um erro claro, antes de qualquer e-mail ser processado

#### Scenario: Comportamento do SMTP depois da extração é preservado
- **WHEN** a aplicação sobe com `EMAIL_PROVIDER` ausente (ou `"smtp"`) e as mesmas variáveis `SMTP_*`/`MAIL_FROM` de
  hoje
- **THEN** o comportamento observável de `onModuleInit` é o mesmo que `mail.service.ts` tem hoje: erro alto (não
  derruba o boot) quando `SMTP_HOST` ausente em produção, erro alto quando `MAIL_FROM` ausente ou com domínio de
  exemplo em produção, e sem `SMTP_HOST` configurado o worker não envia e apenas loga (sem dado pessoal)

### Requirement: Conexão Redis do BullMQ vive num módulo compartilhado
A configuração de conexão do BullMQ (`REDIS_URL`, `maxRetriesPerRequest: null`) SHALL viver em um módulo
compartilhado reaproveitado por todas as filas da aplicação, e SHALL NOT ser duplicada ou depender implicitamente de
qual módulo de feature a declara primeiro.

#### Scenario: Filas existentes continuam funcionando depois da extração
- **WHEN** a aplicação sobe depois da conexão Redis do BullMQ ser extraída para o módulo compartilhado
- **THEN** as filas `campaign-runs` (`campaigns` module) e `sales-post-dispatch` (`automation` module) continuam
  funcionando sem nenhuma mudança de comportamento observável

#### Scenario: Nova fila de e-mail reaproveita a mesma conexão
- **WHEN** a fila `email-outbound` é registrada
- **THEN** ela usa a mesma configuração de conexão do módulo compartilhado, sem declarar uma conexão Redis própria
