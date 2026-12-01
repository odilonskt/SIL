# TLS, HSTS, segredos e versão do Node (lido em 2026-11-30)

Fontes: RFC 6797 (https://datatracker.ietf.org/doc/html/rfc6797); OWASP Transport Layer Security (https://cheatsheetseries.owasp.org/cheatsheets/Transport_Layer_Security_Cheat_Sheet.html);
OWASP HTTP Strict Transport Security (https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Strict_Transport_Security_Cheat_Sheet.html);
OWASP Secrets Management (https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html);
Next.js, variáveis de ambiente (https://nextjs.org/docs/app/guides/environment-variables, `lastUpdated` 2026-08-25);
Node.js, versões (https://nodejs.org/en/about/previous-releases).

## TLS (OWASP Transport Layer Security)
- "Aplicações web devem usar TLS 1.3 por padrão e podem aceitar TLS 1.2 por compatibilidade." TLS 1.0 e 1.1 estão obsoletos pela RFC 8996 (março de 2021) e devem ser desligados; SSLv2 e SSLv3 sempre.
- Site público pode ouvir a porta 80 só para redirecionar com 301 e depois aplicar HSTS. Endpoint só de API deve desligar HTTP ou falhar a requisição sem cifra, em vez de redirecionar.
- Certificado: RSA de pelo menos 2048 bits, SHA-256 (não MD5 nem SHA-1), nome principal no SAN. A página não traz regra de TLS para banco de dados.

## HSTS
- RFC 6797, seção 6.1: o cabeçalho é `Strict-Transport-Security`; `max-age` (segundos) é **obrigatório**; `includeSubDomains` é opcional e sem valor; cada diretiva aparece só uma vez. Exemplos da RFC: `max-age=31536000` e `max-age=15768000 ; includeSubDomains`.
- `max-age=0` manda o navegador esquecer o host (seção 6.1.1/8.1). Resposta HSTS recebida por transporte sem TLS **deve ser ignorada** (8.1); o servidor não deve enviá-la em HTTP (7.2).
- Primeira visita: a RFC chama de "Bootstrap MITM" (14.6): a primeira requisição por `http://` ainda vai sem proteção. Mitigações citadas: política declarada pelo usuário e lista pré-carregada (seção 12).
- `preload` **não** faz parte da RFC; ela só cita a lista pré-carregada como opcional para quem faz o navegador (7.1 e 12.3).
- OWASP HSTS: exemplo recomendado `max-age=63072000; includeSubDomains; preload`. `includeSubDomains` bloqueia páginas que só servem em HTTP. `preload` "pode ter consequências PERMANENTES" e ainda exige pedir a inclusão em hstspreload.org. Para começar, a página dá `max-age=86400; includeSubDomains` e manda subir o valor depois que não houver erro.

## Segredos (OWASP Secrets Management)
- Não deixe segredo no código, em arquivo de config ou na imagem do contêiner; injete no deploy. Variável de ambiente é opção mais fraca: "não recomendada, a menos que os outros métodos não sejam possíveis" (aparece em dump e log).
- Rotação regular para o segredo roubado valer pouco; reiniciar a aplicação não revoga a credencial roubada. Menor privilégio por segredo. Segredos de produção separados dos de desenvolvimento. Auditar quem leu e quando.
- Vazou: revogar na hora, rotacionar, apagar de código e logs, investigar pelos logs, documentar.
- CI/CD: evitar credencial estática; preferir token OIDC de curta duração.

## `NEXT_PUBLIC_` (Next.js)
- Variável sem o prefixo só existe no Node. Com `NEXT_PUBLIC_`, o valor é gravado ("inlined") no JavaScript enviado ao navegador, em `next build`, e fica congelado; mudar a variável depois não muda o app construído. Segredo de verdade nunca leva esse prefixo.
- Para valor de execução (não de build), a doc manda ler no servidor em renderização dinâmica ou expor por uma API própria.

## Versão do Node (nodejs.org, previous-releases)
- "Aplicações em produção só devem usar versões Active LTS ou Maintenance LTS." Na página de hoje: v27 em alfa; v26, v24 e v22 como LTS; v25, v23 e v20 como EOL (v20 com data 2026-03-24 na coluna). Os rótulos "Active" e "Maintenance" não aparecem na tabela.
- O repo exige Node 22 (`engines` do `package.json` da raiz, ver `CLAUDE.md`). As docs do Node usadas aqui são as de v22. Ao subir de major, reler as notas de `crypto` (por exemplo, tag de GCM com tamanho diferente de 128 bits sem `authTagLength` deixa de valer na v26.0.0).

## O que o SIL faz
- HSTS no nginx de produção: `add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;` nos blocos `server` (`nginx.conf:94`) e de `location` (`:169`). Sem `preload`. Staging não envia HSTS de propósito (só serve HTTP, `nginx.staging.conf` linhas 77 e 152).
- Em `nginx.conf` 88-91, `ssl_certificate`, `ssl_certificate_key`, `ssl_protocols TLSv1.2 TLSv1.3` e `ssl_ciphers` estão **comentados**; o próprio `nginx.staging.conf` (linha 4) avisa que o bloco 443 de produção não sobe sem certificado. Com 80 para 443 por `301` (`:76`).
- API: `helmet` em `main.ts` (CSP restrita só em produção); a opção de HSTS do helmet não foi conferida.
- Segredos: tabela de `docs/DEPLOY_AWS.md` linha 82 diz que `JWT_SECRET`, `CREDENTIAL_ENCRYPTION_KEY`, tokens de bot, segredos do Stripe, `DATABASE_URL`, `REDIS_URL` e SMTP ficam no AWS Secrets Manager e entram na tarefa pela definição (`secrets`). Isso chega ao contêiner como variável de ambiente; é o caminho "injetar no deploy", não "variável escrita à mão".
- Variáveis do frontend com `NEXT_PUBLIC_` achadas: `API_URL`, `APP_URL`, `STRIPE_KEY` (chave publicável do Stripe), `GOOGLE_CLIENT_ID`, `GA_ID`, `SENTRY_DSN` e flags `ENABLE_*`. Nenhuma é segredo.
- `.env.example` linha 45 traz o texto de exemplo `JWT_SECRET=seu_jwt_secret_muito_seguro_com_minimo_32_caracteres`: é exemplo, mas o schema só exige 16 (`env.schema.ts:22`).

## Não verificado
- Se a produção termina o TLS no nginx ou no ALB da AWS (o repo tem os dois indícios) e, portanto, se o `nginx.conf` é o que vale.
- Se `DATABASE_URL` usa `sslmode` e se o Redis usa `rediss://`.
- Se o `helmet` envia HSTS na API e com que `max-age`.
- Se o domínio está na lista de pré-carga (hstspreload.org); a OWASP não lista os requisitos de elegibilidade.
- A RFC 6797 foi lida só até a seção 14.8 (resumo de modelo); apêndices e IANA não.
- Datas do Node vêm da coluna "Last updated" da página; não confirmei o fim de vida do v22.
