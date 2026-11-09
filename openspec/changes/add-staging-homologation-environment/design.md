## Contexto

Staging precisa se comportar como produção (mesmas imagens, mesmo Compose de quatro serviços + nginx) mas em
infraestrutura, rede, dados e segredos totalmente isolados, e o deploy automático depende de um host que ainda não
existe. As decisões abaixo registram as alternativas descartadas e por quê.

## D1: `NODE_ENV` do backend em staging continua `production`, não um novo valor `staging`

`packages/backend/src/config/env.schema.ts:4` declara
`NODE_ENV: z.enum(['development', 'production', 'test']).default('development')`. Adicionar `'staging'` ao enum é
mudança de código do backend (fora do escopo do agente `devops`, que só mexe em `.env*.example` e compose/CI) e pode
ter efeito colateral em qualquer `if (NODE_ENV === 'production')` espalhado pelo código que staging também precisa
satisfazer (ex.: desligar logs verbosos, servir build otimizado do Next.js).

**Decisão**: `docker-compose.staging.yml` define `NODE_ENV=production` no backend e `NEXT_PUBLIC_ENV=staging` só no
frontend (variável pública, não validada por schema Zod, já usada hoje como string livre em
`docker-compose.prod.yml` `frontend.build.args.NEXT_PUBLIC_ENV`). A distinção staging-vs-produção é por
infraestrutura (rede, host, banco, segredos, imagem com tag `:staging`), não por branch de código no backend.

**Alternativa descartada**: adicionar `'staging'` ao enum do backend. Ficaria mais "correto" semanticamente, mas é
mudança de `packages/backend` (agente `backend`, não `devops`) e esta change não toca `packages/`. Se o dono quiser
isso no futuro, é uma change pequena e separada.

## D2: Deploy por SSH nativo do runner, não por Action de terceiro

Toda action de terceiro neste repo está presa por SHA de commit com o nº de versão em comentário (ver
`.github/workflows/backend-deploy.yml`, e o trabalho em andamento de `harden-github-actions`). Para uma action nova de
SSH (ex. `appleboy/ssh-action`) eu precisaria resolver e registrar o SHA correto, o que não dá para verificar sem
acesso à rede neste ambiente — registrar um SHA não verificado seria pior que não pinar.

**Decisão**: `deploy-staging` usa só `ssh`/`scp`, binários já presentes em `ubuntu-latest`. A chave privada
(`secrets.STAGING_SSH_KEY`) é escrita num arquivo temporário do job (`$RUNNER_TEMP`, nunca no workspace do checkout,
nunca em log) com `chmod 600`, usada com `ssh -i`, e o arquivo morre com o runner efêmero. Zero actions novas de
terceiro, zero SHA para inventar.

**Alternativa descartada**: `appleboy/ssh-action` ou `webfactory/ssh-agent`. Mais conciso, mas introduz uma
dependência de terceiro sem o SHA pinado corretamente — quem aplicar esta change com acesso à rede pode trocar depois,
registrando o SHA real.

## D3: Imagens buildadas uma vez no CI, host de staging só faz `pull`

Duas formas de colocar a imagem nova no host: (a) o host clona o repo e builda localmente (`docker compose up -d
--build`), ou (b) o CI builda, publica no `ghcr.io` e o host só puxa a tag `:staging`.

**Decisão**: (b). `docker-compose.staging.yml` declara `image:` (a tag publicada) **e** `build:` (mesmo Dockerfile de
produção) no mesmo serviço — padrão suportado pelo Compose: `docker compose build` usa `build:` e marca o resultado
com a tag de `image:`; `docker compose pull`/`up` sem `--build` busca a tag publicada. Isso permite: no CI, builda uma
vez e publica (reaproveitando os steps de `backend-deploy.yml`); no host, só baixa a imagem já pronta (deploy mais
rápido, sem gastar CPU do host de staging builda); e, para quem quiser rodar `docker-compose.staging.yml` localmente
sem depender do `ghcr.io`, `docker compose -f docker-compose.staging.yml build` ainda funciona.

**Alternativa descartada**: build no host via `git pull && docker compose up -d --build`. Mais simples (sem
`ghcr.io`), mas builda a imagem duas vezes (uma no CI para validar, outra no host) e deixa o host de staging mais
lento/pesado a cada push em `develop`; também não reaproveita os steps de build já existentes como o enunciado pede.

## D4: Rede e portas isoladas, mas sem replicar o hardening completo de produção

`docker-compose.prod.yml` hoje publica porta do Postgres e não exige senha forte por padrão (`POSTGRES_PASSWORD`
default `postgres`); a change `harden-compose-network-exposure` (aberta, não arquivada) vai corrigir isso lá.

**Decisão**: `docker-compose.staging.yml`, por ser arquivo novo, já nasce mais estrito que o `docker-compose.prod.yml`
atual nos pontos baratos (sem porta de Postgres/Redis no host, `POSTGRES_PASSWORD`/`JWT_SECRET` obrigatórios sem
default), mas não replica o resto do hardening planejado (senha obrigatória no Redis, nginx como único ponto de
entrada) para não editar os mesmos arquivos-modelo em duas changes concorrentes e não expandir o escopo desta change
além de "criar o ambiente de staging". Quando `harden-compose-network-exposure` for arquivada, um ajuste pequeno e
separado replica o resultado final em `docker-compose.staging.yml`.

## D5: `nginx.staging.conf` próprio, não reaproveita `nginx.conf` de produção

`nginx.conf` (produção) tem `listen 443 ssl http2` com `ssl_certificate`/`ssl_certificate_key` comentados
(linhas 72-76) — sem esses arquivos, o nginx não inicia (`nginx: [emerg] no "ssl_certificate" is defined`). Isso já
está registrado como problema conhecido em `harden-compose-network-exposure` ("`nginx.conf` escuta `443 ssl` ...
tende a não iniciar"). Staging precisa subir de fato sem exigir um certificado real antes de o dono ter domínio.

**Decisão**: `nginx.staging.conf` serve só HTTP (porta `8080` por padrão), com os mesmos upstreams (`frontend:3000`,
`backend:3001` — nomes de serviço internos, iguais aos de produção), as mesmas zonas de rate limit e os mesmos
cabeçalhos de segurança do bloco HTTPS de `nginx.conf`, sem o redirecionamento para HTTPS nem o `server` `443`. Fica
pronto para, no futuro, ganhar TLS do mesmo jeito que `harden-containers-and-nginx` fará para produção.

## D6: `tasks.md` não inclui testes `3.x` com um host real

Diferente de `fix-prod-compose-runtime`/`harden-compose-network-exposure` (que sobem o compose de verdade com
`docker compose up`), este ambiente não tem daemon Docker disponível nem host de staging neste sandbox. As tasks de
validação integrada (subir o stack, testar o deploy por SSH, confirmar TLS) ficam marcadas `[HUMANO]` ou
`[verifier, quando houver host]`, igual ao padrão de `harden-github-actions` tasks 5.1-5.4.
