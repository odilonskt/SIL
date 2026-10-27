# Tasks

Executor: `devops`. **[HUMANO]** marca o que só quem opera faz (certificado, DNS). Pré-requisito: `fix-prod-compose-runtime`
aplicada. Docker precisa estar rodando (hoje o daemon está parado nesta máquina). Nunca `down -v` nem `prune`; valores
de teste descartáveis. Para testar TLS antes de `harden-compose-network-exposure` (grupo 4), subir o nginx com
`--profile nginx-optional`.

## 1. Testes primeiro (devops)

- [ ] 1.1 Escrever `scripts/check-container-hardening.sh` que executa os cenários da spec: `id -u` nos dois serviços, `ls .bin` sem `eslint|jest|prettier|nest`, `grep "image: nginx"` sem `latest`, `curl -skI` com `Server` sem versão e quatro headers em `/`, `/health` e num asset real de `/_next/static/`, `openssl s_client -tls1_1` falhando. Verificar com `bash scripts/check-container-hardening.sh` falhando antes dos grupos 2 a 4 e passando no fim
- [ ] 1.2 Antes de editar o `nginx.conf`, confirmar a suspeita dos estáticos: subir o stack de teste atual e pedir um `.js` de `/_next/static/`. Verificar com `curl -skI https://127.0.0.1/_next/static/<arquivo-real>.js` e registrar o status obtido (404 confirma a suspeita) no PR

## 2. Imagens não-root e enxutas (devops)

- [ ] 2.1 `packages/backend/Dockerfile` (estágio `production`, linhas 28-46): estágio `prod-deps` só com dependências de produção, `COPY --chown=node:node`, `RUN mkdir -p uploads/avatars && chown -R node:node uploads`, `USER node`, sem copiar o `/app/node_modules` da raiz se o `nohoist` se confirmar. Verificar com `docker compose -f docker-compose.prod.yml build backend` e `docker compose -f docker-compose.prod.yml run --rm --no-deps --entrypoint id backend -u` imprimindo número diferente de 0
- [ ] 2.2 `packages/frontend/Dockerfile` (estágio `production`, linhas 27-43): reescrever as `COPY` sem o aninhamento `packages/frontend/packages/frontend`, só dependências de produção, `--chown=node:node`, `.next/cache` gravável, `USER node`, `CMD` que execute o script `start` do frontend (não o da raiz). Verificar com `docker compose -f docker-compose.prod.yml build frontend` e `... run --rm --no-deps --entrypoint id frontend -u` diferente de 0
- [ ] 2.3 Subir `postgres redis backend frontend` com valores de teste. Verificar com `docker compose -f docker-compose.prod.yml ps` mostrando `backend` e `frontend` `healthy`, e `... run --rm --no-deps --entrypoint sh backend -c "touch uploads/avatars/.w && rm uploads/avatars/.w"` com código 0
- [ ] 2.4 Conferir ausência de devDependencies. Verificar com `docker compose -f docker-compose.prod.yml run --rm --no-deps --entrypoint sh backend -c 'ls node_modules/.bin /app/node_modules/.bin 2>/dev/null | grep -E "^(eslint|jest|prettier|nest)$"'` vazio (e o equivalente no frontend)

## 3. Migrações sem devDependencies no runtime (devops)

- [ ] 3.1 Criar o estágio `migrator` no `packages/backend/Dockerfile` (com `prisma`, `prisma.config.ts`, `prisma/`) e o serviço `migrate` em `docker-compose.prod.yml` com `profiles: ['tools']`, `depends_on` do `postgres` saudável e a mesma `DATABASE_URL` do backend. Verificar com `docker compose -f docker-compose.prod.yml --profile tools run --rm migrate npx prisma migrate status` saindo com 0 contra um banco de teste (nunca `migrate reset`)
- [ ] 3.2 Trocar em `docs/DEPLOY.md` (linhas 178 e 437) o `exec backend npx prisma migrate deploy` por `run --rm migrate npx prisma migrate deploy`. Verificar com `grep -n "migrate deploy" docs/DEPLOY.md` mostrando o novo comando e `grep -n "exec backend npx prisma" docs/DEPLOY.md` vazio

## 4. nginx: TLS, versão, headers e estáticos (devops; certificado é HUMANO)

- [ ] 4.1 [HUMANO] Fornecer certificado e chave reais em `./ssl` no servidor (`cert.pem`, `key.pem`; por exemplo via certbot) e o DNS do domínio; nada disso entra no Git. Em teste local, gerar um autoassinado fora do repositório. Verificar com `git ls-files | grep -E "\.(pem|key)$|(^|/)ssl/"` vazio
- [ ] 4.2 Criar `nginx/security-headers.conf` com `Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options` e `Referrer-Policy` (sem CSP, que é de `harden-frontend-headers-and-csp`) e montá-lo em `docker-compose.prod.yml` como `/etc/nginx/security-headers.conf:ro`. Verificar com `docker compose -f docker-compose.prod.yml config | grep -n security-headers`
- [ ] 4.3 Em `nginx.conf`: descomentar `ssl_certificate` e `ssl_certificate_key` (linhas 73-74), `ssl_protocols TLSv1.2 TLSv1.3;`, `ssl_session_tickets off;`, `ssl_session_cache shared:SSL:10m;`; adicionar `server_tokens off;` no `http`; trocar `listen 443 ssl http2` por `listen 443 ssl;` mais `http2 on;` (versão fixada em 1.25.1 ou superior); substituir os `add_header` das linhas 79-83 por `include /etc/nginx/security-headers.conf;`. Verificar com `docker compose -f docker-compose.prod.yml exec nginx nginx -t` mostrando `syntax is ok`
- [ ] 4.4 Corrigir os `location`: `/health` (linha 120-124) e estáticos (134-137) passam a incluir o arquivo de headers; o de estáticos ganha `proxy_pass http://frontend;` com os `proxy_set_header` do `location /`, e `location ^~ /_next/static/` recebe `Cache-Control "public, immutable"`. Verificar com `curl -skI https://127.0.0.1/_next/static/<arquivo-real>.js` retornando 200 com `immutable` e os quatro headers, e `grep -n add_header nginx.conf` sem nenhum `add_header` fora de um bloco que inclui o arquivo
- [ ] 4.5 Fixar a imagem: trocar `nginx:latest` (linha 113 de `docker-compose.prod.yml`) por `nginx:X.Y.Z-alpine` da série estável corrente, conferida na página oficial no dia. Verificar com `grep -n "image: nginx" docker-compose.prod.yml` sem `latest`
- [ ] 4.6 Validar TLS no stack de teste. Verificar com `openssl s_client -connect 127.0.0.1:443 -tls1_1 </dev/null` falhando, `-tls1_2` concluindo, e `curl -skI https://127.0.0.1/ | grep -i "^server:"` sem versão

## 5. Documentação e fechamento (devops)

- [ ] 5.1 Atualizar `docs/DEPLOY.md` e `docs/PRODUCTION_SETUP.md` (TLS ativo, onde ficam cert/chave, fluxo de migração, usuário não-root, `uploads/` sem volume como pendência). Verificar com `grep -n -i "ssl_certificate\|migrate\|uploads" docs/DEPLOY.md docs/PRODUCTION_SETUP.md` mostrando as menções
- [ ] 5.2 Rodar o script da 1.1 inteiro. Verificar com `bash scripts/check-container-hardening.sh` saindo 0

## Workflow follow-up

`qa` repete 2.3, 4.4 e 4.6 de forma independente; `devops` abre issues para o que ficou fora (volume de `uploads/`,
`read_only`/`cap_drop`, nginx sem root, `standalone` do Next, CSP em `harden-frontend-headers-and-csp`); arquivar a change
só depois da revisão (`openspec archive`), antes de aplicar o grupo 4 de `harden-compose-network-exposure`.
