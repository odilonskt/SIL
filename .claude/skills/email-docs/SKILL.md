---
name: email-docs
description: Reúne fatos de fontes oficiais (nodemailer.com, RFCs 7208/6376/8301/9989/2369/8058/3463, requisitos de remetente em massa do Google e da Microsoft, LGPD art. 6 a 10) sobre e-mail transacional e de marketing do SIL, e o que o código do backend já faz e o que falta. Usar ao mexer em shared/mail (MailService, SmtpEmailProvider, EmailOutboundProcessor), ao configurar SMTP, SPF, DKIM e DMARC, ao enviar e-mail de marketing ou aviso em lote, ao tratar bounce, reclamação ou descadastro. Segurança e LGPD gerais ficam em nestjs-seguranca-solid e lgpd-docs; fila em bullmq-docs.
---

# email-docs (nodemailer ^10, SPF/DKIM/DMARC, descadastro, bounce; lido em 2026-11-30)

Base: `N` = https://nodemailer.com . O WebFetch devolve resumo de modelo, não o texto bruto: confirme o que for crítico.
Leia só a referência da tarefa. Cada arquivo traz as URLs e uma linha "Não verificado". Não é parecer jurídico.

| Tarefa | Referência |
|---|---|
| createTransport, STARTTLS, porta, timeouts, pool, erros do nodemailer, `list`, `headers`, DKIM do nodemailer | references/nodemailer-smtp.md |
| SPF, DKIM, DMARC, alinhamento, DNS do subdomínio, RFC 7489 obsoleta | references/autenticacao-spf-dkim-dmarc.md |
| List-Unsubscribe, One-Click (RFC 8058), regras do Google e da Microsoft, texto alternativo | references/entregabilidade-cabecalhos.md |
| Bounce duro e mole, reclamação, lista de supressão, consentimento e LGPD para marketing | references/bounce-supressao-consentimento.md |

## 10 armadilhas

1. `secure` é `false` por padrão e vira `true` na porta 465; nas portas 587 e 25 deixe `false` e a conexão sobe por STARTTLS. `N/smtp`
2. `requireTLS: true` faz o envio falhar se o servidor não oferece STARTTLS (padrão `false`); `ignoreTLS` pula o STARTTLS e `opportunisticTLS` cai para texto puro se o upgrade falhar. `N/smtp`
3. Padrões do nodemailer: `connectionTimeout` 120 s, `greetingTimeout` 30 s, `socketTimeout` 600 s; um SMTP travado segura o worker. `N/smtp`
4. O erro do nodemailer traz `permanent` (`true` = 5xx, não repita igual); sem resposta do servidor decida pelo `code` (`EAUTH` pede credencial nova, não retry). `N/errors`
5. `EABORT` não deve ser reenviado sozinho: o servidor pode já ter aceitado e o reenvio duplica. `N/errors`
6. `List-Unsubscribe-Post: List-Unsubscribe=One-Click` só vale com um URI HTTPS em `List-Unsubscribe` e assinatura DKIM cobrindo os dois cabeçalhos; mailto sozinho não é one-click. https://www.rfc-editor.org/rfc/rfc8058.html
7. Para o Google, one-click só é exigido em e-mail de marketing e promocional; reset de senha e confirmação são transacionais e ficam de fora. https://support.google.com/a/answer/14229414
8. DMARC passa se SPF **ou** DKIM passar **alinhado** com o domínio do `From`; SPF alinha pelo MAIL FROM (return-path), não pelo `From`. https://www.rfc-editor.org/rfc/rfc9989.html
9. SPF: um único registro TXT por nome, no máximo 10 consultas DNS (`include`, `a`, `mx`, `ptr`, `exists`, `redirect`); passar disso dá `permerror`. https://www.rfc-editor.org/rfc/rfc7208.html
10. A RFC 7489 foi substituída pela RFC 9989 (a tag `pct` saiu, entrou `t=y|n`); chave DKIM RSA de pelo menos 1024 bits, 2048 recomendado. https://www.rfc-editor.org/rfc/rfc8301.html

## No SIL (conferido em `packages/backend/src/modules/shared/mail/` e `docs/EMAIL_DNS.md`, 2026-11-30)
Já faz:
- `nodemailer` 10.6.1 (`^10.6.1`). `SmtpEmailProvider` define `connectionTimeout` 10 s, `greetingTimeout` 10 s e `socketTimeout` 30 s; porta padrão 587, `secure` por `SMTP_SECURE`. Um único provider (`EMAIL_PROVIDER` só aceita `smtp`).
- Sempre manda `text` além de `html`: `MailService` gera por `textFromHtml` (remove tags; sem conversor de links).
- Fila BullMQ `email-outbound`: 5 tentativas, backoff exponencial de 10 s, `jobId` determinístico (dedupe), retém 200 jobs. Formato de endereço inválido vira `UnrecoverableError` (sem retry).
- `Message-ID` próprio (UUID no domínio do `MAIL_FROM`). Log sem PII: `hashRecipient`, `maskEmails`, erro com o endereço trocado pelo hash.
- `EmailFlow` separa `transactional` e `marketing`; no processor só `marketing` recebe `List-Unsubscribe` e `List-Unsubscribe-Post`.
- Aviso de status: inscrição com dupla confirmação, `StatusSubscriber.confirmedAt`, link de descadastro no corpo (`POST /health/unsubscribe` com token; o GET só redireciona ao frontend).
- `docs/EMAIL_DNS.md`: subdomínios separados para transacional e marketing, SPF/DKIM/DMARC e endurecimento do DMARC.

Falta (fato do código):
- Ninguém envia como `marketing`: `MailService.enqueue` fixa `flow: 'transactional'`. O ramo de marketing do processor nunca roda.
- Esse ramo, se rodasse, está incompleto: o `List-Unsubscribe` padrão é `<mailto:unsubscribe@example.com>` (placeholder) e o `List-Unsubscribe-Post` é posto sempre, sem URI HTTPS. Não atende RFC 8058 nem o Google.
- O e-mail de aviso de status (`status.update`, em lote) sai como `transactional`, sem cabeçalho `List-Unsubscribe`; o descadastro só está no corpo.
- Nenhuma supressão: sem tabela, sem webhook de bounce ou reclamação, sem checagem de endereço suprimido antes de enfileirar.
- O processor não olha `error.permanent` nem `responseCode`: todo erro SMTP (inclusive 5xx e `EAUTH`) é relançado e tenta 5 vezes.
- Sem campo de consentimento de marketing no `schema.prisma` (só `ZapiConsent`, `aiAutoPublishOptIn` e a confirmação do aviso de status).
- Sem `pool`, `requireTLS`, `dkim` nem `replyTo` no transporte; sem `rateLimit` no transporte; o `@Processor('email-outbound')` não define `concurrency` nem `limiter`.
- Sem `SMTP_HOST` o provider devolve sem enviar e o processor ainda loga "e-mail enviado".
- `docs/EMAIL_DNS.md` cita `pct=` do DMARC, que a RFC 9989 removeu (a 7489 está obsoleta). Provedor e domínio ainda dependem da issue #161.

## Não verificado
- Se o `List-Unsubscribe-Post` entra na assinatura DKIM padrão do nodemailer (a página só diz "padrões da RFC 4871"). Hoje o DKIM, se houver, é do provedor SMTP, ainda não escolhido.
- Limiar de 5.000 por dia do Google é por domínio primário e permanente; a página usa "mais de" e "5.000 ou mais". Contagem real do SIL não medida.
- A obrigação de rejeição da Microsoft (data não anunciada na fonte lida). Detalhes de cada ponto em cada referência.
