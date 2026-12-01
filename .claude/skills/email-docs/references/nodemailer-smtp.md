# nodemailer: SMTP, STARTTLS, timeouts, pool, erros (v10)

Lido em 2026-11-30. Fontes:
- https://nodemailer.com/smtp
- https://nodemailer.com/smtp/pooled
- https://nodemailer.com/errors
- https://nodemailer.com/message
- https://nodemailer.com/message/custom-headers
- https://nodemailer.com/message/list-headers
- https://nodemailer.com/dkim

## Transporte SMTP (`/smtp`)
- `secure`: padrão `false`; vira `true` na porta 465. Em 587 e 25 deixe `false` para a conexão subir e ser atualizada por STARTTLS.
- `port`: 587 (465 se `secure: true`).
- `requireTLS` (`false`): com `true`, o envio falha se o servidor não suporta STARTTLS.
- `ignoreTLS` (`false`): com `true`, pula o STARTTLS mesmo anunciado; a conexão fica sem criptografia.
- `opportunisticTLS` (`false`): com `true`, se o upgrade STARTTLS falhar, segue sem criptografia e pula a autenticação, salvo `forceAuth`.
- Prazos: `connectionTimeout` 120000 ms (DNS, TCP, TLS, saudação, STARTTLS), `greetingTimeout` 30000 ms, `socketTimeout` 600000 ms (ocioso).
- `auth`: omita para enviar sem autenticação; padrão é login; OAuth2 com `type: "oauth2"`.
- `tls`: repassado ao `TLSSocket` do Node; `tls.servername` é obrigatório se `host` for IP.
- `name`: host enviado no EHLO (FQDN local, senão `[127.0.0.1]`).

## Pool (`/smtp/pooled`)
- `pool: true` liga; padrão `false`. `maxConnections` 5, `maxMessages` 100 por conexão, `rateDelta` 1000 ms, `rateLimit` 0 (desligado; vale para o conjunto das conexões).
- Indicado para lote rápido (evita refazer o handshake TLS) ou quando o provedor limita conexões simultâneas.
- `close()` não é obrigatório (conexões ociosas fecham após `socketTimeout`); serve ao desligar a aplicação e rejeita as mensagens na fila com "Connection pool was closed".

## Mensagem (`/message`)
- `text` e `html` são partes separadas. A página não diz que o `text` seja gerado a partir do `html`: mande os dois.
- `headers`: objeto ou array de `{key, value}`; chaves ganham maiúscula inicial; valores não ASCII viram MIME-word; linhas longas são dobradas em 78 colunas.
- `headers` não deve levar From, To, Subject e Message-ID: as propriedades próprias vencem.
- `{ prepared: true, value }` usa o valor sem processar (`foldLines: true` mantém a dobra).
- `list`: `list: { unsubscribe: "https://..." }` gera `List-Unsubscribe: <https://...>`; objeto `{ url, comment }` gera `<url> (comentário)`; e-mail vira `mailto:`; array gera uma linha por item, array aninhado gera uma linha com URLs separadas por vírgula.
- A página do `list` não cita `List-Unsubscribe-Post`: ponha esse cabeçalho em `headers`.
- `messageId` (aleatório se omitido), `envelope`, `replyTo`, `priority` (`high`/`low` acrescentam X-Priority, X-MSMail-Priority e Importance).

## Erros (`/errors`)
- Códigos: `ECONNECTION` (inclui 421), `ETIMEDOUT` (com `timeoutType`: `CONNECT_TIMEOUT`, `GREETING_TIMEOUT`, `UPGRADE_TIMEOUT`, `SOCKET_TIMEOUT`), `ESOCKET`, `EDNS`, `ETLS`, `EAUTH`, `ENOAUTH`, `EOAUTH2`, `EENVELOPE`, `EMESSAGE`, `EPROTOCOL`, `ESTREAM`, `EABORT`, `EMAXRECIPIENTS`, `EOTP`.
- Propriedades: `responseCode` (ex. 535), `response`, `command`, `permanent` (`true` em 5xx exceto 503; `false` em 4xx, 503 ou 2xx/3xx inesperado; ausente sem resposta).
- Retry: use `permanent` se existir (`true` = não repita igual). Sem resposta, decida pelo `code`: `ECONNECTION`, `ETIMEDOUT`, `EDNS`, `ESOCKET` costumam valer nova tentativa; `EAUTH` e `ENOAUTH` pedem credencial corrigida; `EENVELOPE` pede tirar os destinatários inválidos; `EABORT` não reenviar sozinho (possível duplicata).

## DKIM do nodemailer (`/dkim`)
- Opção `dkim`: `domainName`, `keySelector`, `privateKey` (PEM) obrigatórios; `headerFieldNames` (lista com `:`) e `skipFields`.
- Sem `headerFieldNames`, assina os cabeçalhos padrão da RFC 4871. A página não diz como `headerFieldNames` e `skipFields` interagem juntos.

## Não verificado
- Se os cabeçalhos `List-Unsubscribe` e `List-Unsubscribe-Post` estão no conjunto assinado por padrão (RFC 8058 exige que estejam em `h=`): defina `headerFieldNames` de forma explícita se assinar pelo nodemailer.
- O que o nodemailer faz quando o servidor não anuncia STARTTLS e `requireTLS` é `false` (a página não descreve).
- Número de versão: a página não mostra a versão do pacote; a instalada no backend é 10.6.1 (`package.json`, `^10.6.1`).
- Páginas `/usage` e `/about` voltaram vazias no WebFetch: `sendMail` (accepted, rejected, response) e `verify()` não foram lidos.
