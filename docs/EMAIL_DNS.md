# E-mail: captura em desenvolvimento e DNS de envio

Runbook do #163. O provedor de envio, os domínios e os remetentes são decisão do dono (#161); este documento é
genérico e **não contém nenhum segredo nem valor real**. Quem edita o DNS é uma pessoa: o repositório só documenta.

## Variáveis lidas pelo backend

`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` e `MAIL_FROM` (declaradas em
`packages/backend/src/config/env.schema.ts`). Sem `SMTP_HOST`, o `MailService` só loga o destinatário e o assunto.
Os compose de produção e staging repassam essas variáveis do ambiente (`${SMTP_HOST:-}` etc.); os `.env*.example`
só têm placeholders.

## Desenvolvimento: Mailpit

`docker compose up` sobe o `mailpit` (imagem fixada em `axllent/mailpit`) e o backend envia para `mailpit:1025`.
Nada sai para a rua. A caixa de entrada fica em `http://127.0.0.1:8025` (publicada só no loopback; mude com
`MAILPIT_UI_PORT`). O compose de produção não tem Mailpit.

Verificar que um e-mail chegou (por exemplo, o de redefinição de senha):

```bash
curl -s http://127.0.0.1:8025/api/v1/messages | head -c 600
```

## DNS do domínio de envio

Use **subdomínios separados** para transacional (senha, segurança, cobrança) e marketing, para que a reputação de
um não contamine o outro nem o domínio principal. Exemplo de nomes (ajuste ao domínio decidido em #161):
`mail.seudominio.com.br` (transacional) e `news.seudominio.com.br` (marketing).

| Registro | Onde | Observação |
|---|---|---|
| **SPF** (`TXT`) | no subdomínio de envio | Um único registro por nome, com o `include:` que o provedor indicar. Termina em `-all` ou `~all`. |
| **DKIM** (`TXT` ou `CNAME`) | `<seletor>._domainkey.<subdomínio>` | Os valores vêm do painel do provedor; não invente seletor nem chave. |
| **DMARC** (`TXT`) | `_dmarc.<subdomínio>` | Comece com `v=DMARC1; p=none; rua=mailto:<caixa-de-relatórios>` e só endureça depois. |
| **Return-path / bounce** (`CNAME`/`MX`) | domínio de retorno do provedor | Necessário para o SPF alinhar ao domínio de envio. |

### Endurecimento do DMARC

1. `p=none` com relatório (`rua`) por pelo menos 2 a 4 semanas, lendo os relatórios.
2. Quando SPF e DKIM estiverem alinhados em todo o volume legítimo, `p=quarantine` (se quiser, com `pct=` gradual).
3. Depois de estável, `p=reject`.

### Checklist de verificação

- [ ] Registros publicados (`dig +short TXT <subdomínio>`, `dig +short TXT _dmarc.<subdomínio>`, DKIM pelo seletor).
- [ ] Enviar um e-mail de teste para uma caixa que você controla e abrir os cabeçalhos originais.
- [ ] `Authentication-Results` mostra `spf=pass`, `dkim=pass` e `dmarc=pass`, alinhados ao subdomínio de envio.
- [ ] `MAIL_FROM` usa o subdomínio de envio (não o domínio principal nem `example.com`). Para separar os fluxos, defina `MAIL_FROM_TRANSACTIONAL` (ex.: `no-reply@mail.`) e `MAIL_FROM_MARKETING` (ex.: `ofertas@news.`); o que faltar cai no `MAIL_FROM`.
- [ ] O e-mail não cai em spam nas caixas de teste (Gmail e Outlook).

## Fora deste documento

Contratar o provedor, criar as caixas de relatório e editar o DNS real; o código de envio (camada única, fila,
retry); o envio contra o Mailpit no CI já tem teste (job `E-mail (Mailpit)`, `test/email-mailpit.e2e-spec.ts`, cobre o provider SMTP); falta o fluxo completo com fila e Redis (ver #163).
