## ADDED Requirements

### Requirement: Imagens de produção SHALL rodar como usuário não-root
Os estágios `production` de `packages/backend/Dockerfile` e `packages/frontend/Dockerfile` SHALL declarar `USER node`
(uid diferente de 0), SHALL copiar os arquivos da aplicação com `--chown=node:node` e SHALL deixar graváveis por esse
usuário apenas os diretórios que a aplicação escreve em execução (`uploads/avatars` no backend e `.next/cache` no
frontend). O container SHALL continuar `healthy` e atendendo requisições.

#### Scenario: Processo não é root
- **WHEN** o operador roda `docker compose -f docker-compose.prod.yml run --rm --no-deps --entrypoint id backend -u` (e o mesmo com `frontend`)
- **THEN** a saída é um número diferente de `0` nos dois serviços

#### Scenario: Backend ainda grava avatares
- **WHEN** o operador roda `docker compose -f docker-compose.prod.yml run --rm --no-deps --entrypoint sh backend -c "touch uploads/avatars/.w && rm uploads/avatars/.w"`
- **THEN** o comando termina com código 0

#### Scenario: Stack sobe e fica saudável sem root
- **WHEN** o operador sobe `postgres redis backend frontend` com valores de teste e espera o `start_period`
- **THEN** `docker compose -f docker-compose.prod.yml ps` mostra `backend` e `frontend` como `healthy`

### Requirement: Imagens de produção SHALL conter apenas dependências de produção
O `node_modules` das imagens finais de backend e frontend SHALL NOT conter ferramentas de desenvolvimento (`eslint`,
`jest`, `prettier`, o CLI do Nest). O caminho de migração do banco SHALL continuar disponível sem depender dessas
ferramentas na imagem de runtime.

#### Scenario: Sem ferramentas de desenvolvimento
- **WHEN** o operador roda `docker compose -f docker-compose.prod.yml run --rm --no-deps --entrypoint sh backend -c 'ls node_modules/.bin /app/node_modules/.bin 2>/dev/null | grep -E "^(eslint|jest|prettier|nest)$"'` (e o equivalente no frontend)
- **THEN** a saída é vazia

#### Scenario: Migração continua possível
- **WHEN** o operador roda o caminho de migração documentado em `docs/DEPLOY.md` (serviço `migrate` ou equivalente) com `prisma migrate status`
- **THEN** o comando termina com código 0 contra um banco de teste, sem `prisma migrate reset`

### Requirement: O nginx SHALL terminar TLS 1.2 e 1.3 com certificado configurado
O `nginx.conf` SHALL ativar `ssl_certificate` e `ssl_certificate_key` apontando para `/etc/nginx/ssl`, SHALL restringir
`ssl_protocols` a `TLSv1.2 TLSv1.3`, SHALL desligar `ssl_session_tickets` e SHALL passar em `nginx -t`. Certificado e chave
SHALL NOT ser versionados.

#### Scenario: Configuração válida
- **WHEN** o operador roda `nginx -t` dentro da imagem fixada, com um certificado autoassinado de teste montado em `/etc/nginx/ssl` e o stack no ar
- **THEN** a saída contém `syntax is ok` e `test is successful`

#### Scenario: Protocolo antigo recusado
- **WHEN** o operador roda `openssl s_client -connect 127.0.0.1:443 -tls1_1 </dev/null` e depois `-tls1_2` contra o stack de teste
- **THEN** o handshake com `-tls1_1` falha e o com `-tls1_2` conclui

#### Scenario: Chave fora do Git
- **WHEN** o operador roda `git ls-files | grep -E "\.(pem|key)$|(^|/)ssl/"`
- **THEN** a saída é vazia

### Requirement: O nginx SHALL ocultar a versão e enviar headers de segurança em todas as respostas
O `nginx.conf` SHALL definir `server_tokens off` e SHALL enviar `Strict-Transport-Security`, `X-Content-Type-Options`,
`X-Frame-Options` e `Referrer-Policy` em toda resposta do bloco HTTPS, inclusive nos `location` de estáticos e de
`/health`, por meio de um único arquivo incluído em cada bloco que declarar `add_header`. O `location` de estáticos SHALL
encaminhar ao frontend e SHALL servir os assets do Next com `Cache-Control` imutável.

#### Scenario: Versão oculta
- **WHEN** o operador roda `curl -skI https://127.0.0.1/ | grep -i "^server:"`
- **THEN** a linha mostra `nginx` sem número de versão

#### Scenario: Headers presentes nos estáticos
- **WHEN** o operador roda `curl -skI https://127.0.0.1/_next/static/<arquivo-real>.js` (arquivo obtido do HTML da home)
- **THEN** a resposta é 200, com `Cache-Control` contendo `immutable` e com os quatro headers de segurança

#### Scenario: Headers presentes em /health e na home
- **WHEN** o operador roda `curl -skI https://127.0.0.1/health` e `curl -skI https://127.0.0.1/`
- **THEN** as duas respostas trazem os quatro headers de segurança

#### Scenario: Nenhum add_header solto
- **WHEN** o desenvolvedor roda `grep -n "add_header" nginx.conf`
- **THEN** todo `add_header` restante está num `location` que também inclui o arquivo de headers de segurança, ou não existe (a política de CSP é de `harden-frontend-headers-and-csp`)

### Requirement: A imagem do nginx SHALL ser fixada por versão
O serviço `nginx` de `docker-compose.prod.yml` SHALL usar uma tag com versão completa (por exemplo `X.Y.Z-alpine`)
ou digest, e SHALL NOT usar `latest`.

#### Scenario: Sem latest
- **WHEN** o desenvolvedor roda `grep -n "image: nginx" docker-compose.prod.yml`
- **THEN** a linha contém uma versão numérica completa e não contém `latest`
