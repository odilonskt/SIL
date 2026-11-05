## ADDED Requirements

### Requirement: Layout comum nos e-mails transacionais

Os 9 e-mails (`sendPasswordResetEmail`, `sendNewDeviceLoginEmail`, `sendPasswordChangedEmail`,
`sendSupportTicketCreatedEmail`, `sendSupportTicketUpdatedEmail`, `sendTermsUpdatedEmail`,
`sendStatusSubscriptionConfirmedEmail`, `sendStatusUpdateEmail`, `sendTelegramLinkCodeEmail`) SHALL enviar HTML envolvido por um único layout
comum, com cabeçalho da marca SIL, corpo e rodapé.

#### Scenario: Todo e-mail usa o layout
- **DADO** um `MailService` com `transporter.sendMail` mockado
- **QUANDO** cada um dos 9 métodos é chamado
- **ENTÃO** o `html` enviado contém `<table`, o texto `SIL` no cabeçalho e o rodapé do layout, e ainda contém a
  frase principal original do corpo daquele e-mail

#### Scenario: Compatível com clientes de e-mail
- **DADO** o HTML gerado por qualquer dos 9 métodos
- **QUANDO** o conteúdo é inspecionado
- **ENTÃO** não contém `<svg`, `<style`, `<link` nem `@import`, e o estilo está em atributos `style` inline

#### Scenario: Cores e responsividade
- **DADO** o HTML gerado
- **QUANDO** inspecionado
- **ENTÃO** o cabeçalho usa fundo verde neon com texto escuro, o corpo usa texto escuro sobre fundo claro, e a
  tabela externa tem `width="100%"` com `max-width` no container interno

### Requirement: Assunto e conteúdo preservados

Cada método SHALL manter o mesmo assunto e o mesmo sentido do corpo de antes da mudança.

#### Scenario: Assunto inalterado
- **DADO** `transporter.sendMail` mockado
- **QUANDO** cada método é chamado
- **ENTÃO** `subject` é, respectivamente: "Redefinição de senha", "Novo login detectado na sua conta",
  "Sua senha foi alterada", "Chamado recebido", "Atualização no seu chamado",
  "Atualização nos nossos Termos de Uso", "Inscrição confirmada — status do serviço",
  "Atualização de status do serviço", "Código para vincular o Telegram"

#### Scenario: Link de ação com alternativa em texto
- **DADO** `sendPasswordResetEmail(to, 'https://app.exemplo/reset?t=abc')`
- **QUANDO** o HTML é gerado
- **ENTÃO** contém um `<a href="https://app.exemplo/reset?t=abc">` e a mesma URL também aparece como texto visível
  (alternativa para copiar e colar); o mesmo vale para termos e cancelar inscrição

### Requirement: Dados do usuário escapados

O layout SHALL manter `this.escape` em todo dado de entrada (IP, user agent, assunto/status/resposta do chamado,
mensagem de status, código do Telegram) e SHALL NOT inserir métricas ou promessas novas.

#### Scenario: XSS continua bloqueado
- **DADO** `sendStatusUpdateEmail(to, '<script>alert(1)</script>', url)` e `sendNewDeviceLoginEmail` com
  `userAgent` `<img src=x onerror=alert(1)>`
- **QUANDO** o HTML é gerado
- **ENTÃO** contém `&lt;script&gt;` e `&lt;img`, e não contém `<script>` nem `<img src=x`

### Requirement: Sem SMTP continua só logando

Sem SMTP configurado, o `MailService` SHALL continuar apenas logando o e-mail, sem enviar e sem lançar erro.

#### Scenario: SMTP não configurado
- **DADO** `transporter` nulo (sem `SMTP_HOST`)
- **QUANDO** qualquer dos 9 métodos é chamado
- **ENTÃO** não lança erro, nada é enviado e o logger registra "SMTP não configurado" com `to` e `subject`
