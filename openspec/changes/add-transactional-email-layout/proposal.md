## Why

Os e-mails transacionais de `packages/backend/src/modules/shared/mail/mail.service.ts` saem como `<p>` soltos, sem
marca nem estrutura. Falta identidade visual (SIL) e legibilidade consistente nos clientes de e-mail.

## What Changes

- Um layout HTML comum (função privada/helper no módulo `shared/mail`) que envolve o corpo de cada e-mail:
  cabeçalho com a marca SIL, corpo, rodapé simples.
- Aplicado aos 9 e-mails: reset de senha, novo login, senha alterada, chamado criado, chamado atualizado, termos
  atualizados, inscrição de status confirmada, atualização de status, código para vincular o Telegram.
- Requisitos do layout: tabela responsiva (largura máxima ~600px, fluida em telas pequenas), CSS 100% inline (sem
  `<style>` externo, sem SVG inline, sem webfonts), marca SIL como texto estilizado (wordmark) sobre faixa verde neon
  com texto escuro (mesmo par de cores dos tokens do frontend: neon `oklch(0.87 0.27 145)` com texto `oklch(0.145 0 0)`,
  contraste ~13:1; usar equivalente hex), corpo com texto escuro sobre fundo branco, link de texto alternativo
  ("Se o botão/link não funcionar, copie e cole esta URL") quando houver URL de ação, sem métricas nem promessas
  novas.
- O sentido e o texto do corpo de cada e-mail não mudam; assuntos não mudam; `this.escape` continua em todo dado
  vindo do usuário.

Fora de escopo: novos e-mails; templates em arquivo/engine (MJML, Handlebars); i18n dos e-mails; imagem hospedada
da logo; escape de URLs de ação (já geradas pelo servidor); mudança de SMTP/env.

## Capabilities

### New Capabilities
- `transactional-email-layout`: layout HTML comum dos e-mails transacionais do `MailService`.

### Modified Capabilities
Nenhuma.

## Impact

- `packages/backend/src/modules/shared/mail/mail.service.ts` e `mail.service.spec.ts`.
- Sem migração, sem env nova, sem mudança de API pública do `MailService`.
