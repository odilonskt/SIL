## Why

Os dois Compose publicam serviços internos em todas as interfaces do host (`0.0.0.0`) e usam senhas fracas por padrão.
Verificado em 2026-10-27:

- **`docker-compose.yml` (dev)**: Postgres com usuário e senha default fracos (linhas 7-8) publicado em
  `${POSTGRES_HOST_PORT:-5433}` (linhas 10-13); Redis **sem senha** em `${REDIS_HOST_PORT:-6379}` (linhas 28-31);
  backend em `3001` e o debugger do Node em `9229` (linhas 49-51); frontend em `3000` (linhas 86-87). Sem prefixo de
  IP, o Docker publica em todas as interfaces: qualquer máquina na mesma rede (Wi-Fi de café, VPN, rede do escritório)
  alcança Redis sem autenticação, Postgres com senha conhecida e um debugger que executa código.
- **`docker-compose.prod.yml`**: o Postgres é publicado no host (`'${DB_PORT:-5432}:5432'`, linhas 11-12) com senha
  default `postgres` que não é obrigatória (`${POSTGRES_PASSWORD:-postgres}` nas linhas 9 e 44); o backend (`3001`,
  linhas 49-50) e o frontend (`3000`, linhas 87-88) também são publicados direto, **contornando o nginx** (rate limit,
  headers e TLS do `nginx.conf`). O nginx está sob `profiles: ['nginx-optional']` (linha 127), isto é, não sobe com um
  `docker compose up` simples.
- **Senhas fracas repetidas** em documentação e scripts: `.env.production.example:6` e `:9`, `docs/DEPLOY.md:137`,
  `docs/DOCKER.md:109`, `docs/ENVIRONMENT_VARIABLES.md:27,217,219`, `packages/backend/.env.example:10`,
  `packages/backend/.env.docker.example:10` e `scripts/dev.sh:73`, que **imprime a URL do banco com a senha** no terminal.

Quem sente: o dono (banco e filas de produção alcançáveis da internet se o firewall do host falhar) e o desenvolvedor em
rede compartilhada.

## O que vem primeiro (coordenação)

- **`fix-prod-compose-runtime` vem antes.** Ela cria o serviço `redis` no `docker-compose.prod.yml` (sem porta, volume,
  healthcheck) e troca os healthchecks por `wget`; deixou registrado como fora de escopo a senha do Redis e a remoção da
  porta do Postgres. Esta change parte do compose já corrigido por ela e **não recria** esses itens: só acrescenta senha
  ao Redis, remove portas e torna `POSTGRES_PASSWORD` obrigatória. Se aplicada antes, as duas mexeriam nos mesmos
  trechos (`backend.environment`, `backend.depends_on`, healthchecks) e gerariam conflito.
- **`harden-containers-and-nginx` vem antes do grupo 4 desta change.** Hoje o `nginx.conf` escuta `443 ssl` com
  `ssl_certificate` comentado, e o nginx tende a não iniciar assim (confirmar com `nginx -t`). Tornar o nginx o único
  ponto de entrada só é seguro depois que o TLS estiver configurado lá. Os grupos 1 a 3 (dev, Postgres, Redis, senhas)
  não dependem disso e podem sair antes.
- Ordem recomendada: `fix-prod-compose-runtime` → grupos 1-3 desta change → `harden-containers-and-nginx` → grupo 4 desta
  change.

## What Changes

- Dev: todas as portas publicadas passam a `127.0.0.1:` (Postgres, Redis, backend, frontend); o debugger `9229` fica
  só em `127.0.0.1` no compose de dev e não existe em produção; Redis com `--requirepass`; sem senha default fraca:
  `DB_PASSWORD` e `REDIS_PASSWORD` obrigatórias (`${VAR:?mensagem}`), geradas pelo `scripts/dev.sh` num `.env` ignorado.
- Prod: `POSTGRES_PASSWORD` obrigatória (`${POSTGRES_PASSWORD:?}`) em `postgres` e na `DATABASE_URL` do backend; Postgres
  sem `ports`; Redis com senha (sobre o serviço criado por `fix-prod-compose-runtime`); **só o nginx publica porta**
  (`80` e `443`), e ele deixa de ser opcional; backend e frontend sem `ports`.
- Exemplos, documentação e `scripts/dev.sh` sem senha fraca nem URL com senha impressa.
- Fora de escopo: TLS, headers e imagem do nginx (`harden-containers-and-nginx`); usuário não-root nos containers (idem);
  gerenciador de segredos; rotação de credenciais já vazadas (`rotate-leaked-env-secrets`); firewall do host.

## Capabilities

### New Capabilities
- `compose-network-exposure`: Compose de dev publica só em loopback e de produção só expõe o nginx; Redis e Postgres
  exigem senha forte fornecida pelo operador.

### Modified Capabilities
<!-- nenhuma em `openspec/specs/`. A change `fix-prod-compose-runtime` ainda não arquivada declara
`REDIS_URL=redis://redis:6379`; esta change a substitui por uma URL com senha (ver design.md). -->

## Impact

- `docker-compose.yml`, `docker-compose.prod.yml`, `.env.production.example`, `packages/backend/.env.example`,
  `packages/backend/.env.docker.example`, `.env.example` (raiz), `scripts/dev.sh`,
  `docs/DEPLOY.md`, `docs/DOCKER.md`, `docs/DEVELOPMENT.md`,
  `docs/ENVIRONMENT_VARIABLES.md`, `docs/PRODUCTION_SETUP.md`.
- Variáveis novas obrigatórias: `DB_PASSWORD`, `REDIS_PASSWORD` (dev); `POSTGRES_PASSWORD`, `REDIS_PASSWORD` (prod).
  Variáveis removidas: `DB_PORT` (prod). O backend não muda: `REDIS_URL` já é lida como URL (`app.module.ts:78`,
  `campaigns.module.ts:26`, `health.service.ts:47`) e o `ioredis`/BullMQ aceitam `redis://:senha@host:porta`.
- Sem migration. **Atenção, volume existente**: a senha do Postgres só é definida na primeira inicialização do volume;
  mudar `DB_PASSWORD` depois não altera a senha já gravada (ver `design.md` e a task 1.4).
- Correção de fato frente ao briefing: além de Redis, 9229 e Postgres, o frontend de dev (`3000`) e o backend de dev
  (`3001`) também são publicados em todas as interfaces; e o nginx de produção é `profiles: ['nginx-optional']`, o que
  também precisa mudar para ele ser o único ponto de entrada.
