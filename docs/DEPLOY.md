# 🚀 Guia de Deployment - Backend

Este documento descreve o deploy do backend com Docker e CI/CD. O frontend não tem deploy automático desde a
remoção da Vercel; a hospedagem virá do Terraform (`infra/`).

> Frontend na Cloudflare Workers: veja [DEPLOY_CLOUDFLARE.md](DEPLOY_CLOUDFLARE.md). O backend é publicado à parte (AWS ou este Docker Compose).

## 🧪 Staging (homologação)

Antes de produção existe um ambiente de staging: `.github/workflows/staging.yml` builda e valida o compose a cada
push em `develop` e, se o host estiver configurado, implanta por SSH. É um ambiente separado (compose, rede, portas e
dados próprios, nunca dados reais de cliente) — ver **[STAGING.md](STAGING.md)** para o fluxo completo, os secrets
necessários e como provisionar o host. O merge para `main`/`develop` continua sempre manual; staging não aprova nem
mergeia nada.

## 📋 Requisitos

- Repositório GitHub
- Node.js 22+
- Yarn 1.22.22+

## 🚀 Configuração Inicial

### 1. Preparar Repositório no GitHub

```bash
# Certifique-se que está na branch main
git checkout main

# Push das alterações
git push origin main
```

### 2. Variáveis do frontend

São lidas no build do Next.js (`NEXT_PUBLIC_*`) e ficam no ambiente onde o frontend for hospedado (veja `.env.example`):

```env
# API
NEXT_PUBLIC_API_URL=https://api.seu-dominio.com
NEXT_PUBLIC_APP_URL=https://seu-dominio.com

# OAuth
NEXT_PUBLIC_GOOGLE_CLIENT_ID=seu_client_id
NEXT_PUBLIC_MICROSOFT_CLIENT_ID=seu_client_id
NEXT_PUBLIC_FACEBOOK_APP_ID=seu_app_id

# Analytics
NEXT_PUBLIC_GA_ID=sua_ga_id

# Stripe (opcional)
NEXT_PUBLIC_STRIPE_KEY=pk_live_xxxxx

# Feature Flags
NEXT_PUBLIC_ENABLE_ANALYTICS=true
NEXT_PUBLIC_ENABLE_PAYMENTS=true
```

### 3. Configurar Secrets no GitHub

No GitHub, vá para **Settings** → **Secrets and variables** → **Actions** e adicione:

```
# Backend (if using external service like Railway)
RAILWAY_TOKEN
RENDER_API_KEY
DATABASE_URL
REDIS_URL
JWT_SECRET
STRIPE_SECRET_KEY
```

## 📁 Estrutura de Deployment

### Frontend

Sem deploy automático por enquanto: a hospedagem será provisionada pelo Terraform (`infra/`).

### Backend (Docker)

O backend pode ser deployado em:
- **Railway** (recomendado para começar)
- **Render**
- **Heroku**
- **AWS ECS**
- **Digital Ocean App Platform**

## 🔧 Workflow de Development

### 1. Fazer Alterações Localmente

```bash
# Criar feature branch
git checkout -b feature/minha-feature

# Desenvolver
yarn dev

# Testes
yarn test
yarn lint
yarn type-check

# Commit
git add .
git commit -m "feat: descrição da mudança"
```

### 2. Criar Pull Request

```bash
git push origin feature/minha-feature
```

1. Vá ao GitHub
2. Clique **"Create Pull Request"**
3. O GitHub Actions rodará automaticamente:
   - Tests
   - Lint
   - Type check

### 3. Deploy

O backend é publicado como imagem Docker (ghcr.io) pelo workflow `backend-deploy.yml` ao fazer merge na `main`. O frontend não tem deploy automático até o Terraform existir.
make build           # Build
make docker:rebuild  # Rebuild Docker
make docker:up       # Iniciar
```

## 🏠 Deploy Local

### Preparação

```bash
# 1. Instalar dependências
yarn install

# 2. Preparar variáveis
cp .env.production.example .env.production
```

### Editar `.env.production`

```env
# ❌ Valores de desenvolvimento (NÃO use em produção!)
JWT_SECRET="simple-secret"
DATABASE_URL="postgresql://postgres:senha-fraca@localhost:5432/db"

# ✅ Valores de produção
JWT_SECRET="gVkYp2s5v8x!@#$%^&*()_+-=[]{}ABC123XYZ789..."
DATABASE_URL="postgresql://prod_user:<DEFINA_POSTGRES_PASSWORD>@db.example.com:5432/feedback_prod"
FRONTEND_URL="https://app.example.com"
API_BASE_URL="https://api.example.com"
CORS_ORIGINS="https://app.example.com"
CREDENTIAL_ENCRYPTION_KEY="<openssl rand -hex 32>"
NEXT_PUBLIC_API_URL="https://api.example.com"
```

### Build e Start

```bash
# Build backend
cd packages/backend
yarn build
NODE_ENV=production yarn start &

# Build frontend (em outro terminal)
cd packages/frontend
yarn build
NEXT_PUBLIC_ENV=production yarn start &

# Acessar
# Frontend: http://localhost:3000
# Backend: http://localhost:3001
```

## 🐳 Deploy com Docker

### Docker Compose (Recomendado)

```bash
# 1. Preparar variáveis
cp .env.production.example .env.production
# Editar com valores reais. POSTGRES_PASSWORD e REDIS_PASSWORD são obrigatórias, sem valor padrão:
#   openssl rand -hex 24     # uma senha para cada variável (hex, porque a senha entra em URLs)
grep -v '^#' .env.production | grep DEFINA_     # precisa sair vazio (nenhum placeholder esquecido)
grep -E '^(POSTGRES|REDIS)_PASSWORD=("")?$' .env.production   # precisa sair vazio (senha não preenchida)

# 2. Entregar as variáveis ao Compose. Ele só lê `.env` sozinho, não `.env.production`, e TODO comando precisa
#    delas (build, up, ps, logs, down, exec, `make backup`, `scripts/prod.sh`). Uma vez por sessão do shell:
export COMPOSE_ENV_FILES=.env.production
#    (se o seu Compose não reconhecer a variável: `--env-file .env.production` em cada comando)

# 3. Build e Deploy
docker-compose -f docker-compose.prod.yml build
docker-compose -f docker-compose.prod.yml up -d

# 4. Migrations: já rodam no `up -d` (serviço `migrate`, que o backend aguarda). Se falharem, o `up` sai com
#    erro e o backend não sobe. Para ver o resultado / checar sem aplicar:
docker-compose -f docker-compose.prod.yml logs migrate
docker-compose -f docker-compose.prod.yml run --rm migrate npx prisma migrate status

# 5. Ver status
docker-compose -f docker-compose.prod.yml ps
docker-compose -f docker-compose.prod.yml logs -f
```

### Usando o Script `scripts/prod.sh`

```bash
# Build
./scripts/prod.sh build

# Docker up
./scripts/prod.sh docker:up

# Ver logs
./scripts/prod.sh docker:logs

# Status
./scripts/prod.sh status

# Parar
./scripts/prod.sh docker:down
```

### Comandos Úteis

```bash
# Ver containers rodando
docker-compose -f docker-compose.prod.yml ps

# Ver logs
docker-compose -f docker-compose.prod.yml logs -f

# Logs de serviço específico
docker-compose -f docker-compose.prod.yml logs -f backend
docker-compose -f docker-compose.prod.yml logs -f frontend

# Parar containers
docker-compose -f docker-compose.prod.yml down

# Parar e remover volumes (⚠️ Deleta dados!)
docker-compose -f docker-compose.prod.yml down -v

# Executar comando em container
docker-compose -f docker-compose.prod.yml exec backend bash
# Postgres e Redis não publicam porta no host: o acesso é sempre por `exec` (ou túnel SSH até o host + `exec`)
docker-compose -f docker-compose.prod.yml exec postgres psql -U postgres -d feedback_db
docker-compose -f docker-compose.prod.yml exec redis sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli ping'
```

## 🖥️ Deploy para VPS

### Usando DigitalOcean / AWS / Linode

#### 1. Preparar VPS

```bash
# SSH na VPS
ssh root@seu_servidor_ip

# Atualizar
apt update && apt upgrade -y

# Instalar Docker
curl -fsSL https://get.docker.com -o get-docker.sh
sh get-docker.sh

# Instalar Docker Compose
curl -L "https://github.com/docker/compose/releases/latest/download/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
chmod +x /usr/local/bin/docker-compose

# Instalar Yarn (para build local, opcional)
npm install -g yarn@4.0.0
```

#### 2. Clonar Repositório

```bash
cd /opt
git clone <repo-url> projeto-feedback-prod
cd projeto-feedback-prod

# Ou se não tiver Git, fazer upload dos arquivos
# scp -r ./projeto-feedback-prod root@seu_servidor_ip:/opt/
```

#### 3. Preparar Ambiente

```bash
# Copiar template
cp .env.production.example .env.production

# Editar com valores reais
nano .env.production
```

#### 4. Deploy

```bash
# Opção A: Usando Docker Compose (mais fácil)
docker-compose -f docker-compose.prod.yml build
docker-compose -f docker-compose.prod.yml up -d

# Opção B: Usando script
bash scripts/prod.sh full-deploy
```

#### 5. Configurar SSL (HTTPS)

```bash
# Instalar Certbot
apt install certbot python-certbot-nginx -y

# Gerar certificado
certbot certonly --standalone -d seudominio.com.br

# Copiar certificado para nginx
cp /etc/letsencrypt/live/seudominio.com.br/fullchain.pem ./ssl/cert.pem
cp /etc/letsencrypt/live/seudominio.com.br/privkey.pem ./ssl/key.pem

# Iniciar Nginx (já configurado em docker-compose.prod.yml)
docker-compose -f docker-compose.prod.yml up -d nginx
```

#### 6. Auto-renovar SSL

```bash
# Criar cron job
(crontab -l 2>/dev/null; echo "0 0 1 * * certbot renew") | crontab -
```

### Usando GitHub Actions (Automático)

Veja [`.github/workflows/backend.yml`](../.github/workflows/backend.yml) e [`.github/workflows/frontend.yml`](../.github/workflows/frontend.yml).

Os workflows rodam automaticamente em push para `main` e fazem:

1. ✅ Testes
2. ✅ Build
3. ✅ Push para registry Docker
4. ✅ Deploy na VPS (se configurado)

## 🔐 Variáveis de Ambiente

### Produção - Valores Obrigatórios

```bash
# Database (nunca expor publicamente! o compose não publica a porta do Postgres)
DATABASE_URL="postgresql://user:<DEFINA_POSTGRES_PASSWORD>@db.example.com:5432/feedback_prod"
POSTGRES_DB=feedback_prod
POSTGRES_USER=feedback_user
# Obrigatórias, sem valor padrão (openssl rand -hex 24: hex, porque a senha entra em URLs)
POSTGRES_PASSWORD="<DEFINA_POSTGRES_PASSWORD>"
REDIS_PASSWORD="<DEFINA_REDIS_PASSWORD>"

# Segurança (gerar com: openssl rand -base64 32)
JWT_SECRET="gVkYp2s5v8x!@#$%^&*()_+-=[]{}0000000000000"
JWT_EXPIRATION="7d"

# URLs
FRONTEND_URL="https://app.example.com"
API_BASE_URL="https://api.example.com"
CORS_ORIGINS="https://app.example.com"
CREDENTIAL_ENCRYPTION_KEY="<openssl rand -hex 32>"
NEXT_PUBLIC_API_URL="https://api.example.com"

# Environment
NODE_ENV=production
NEXT_PUBLIC_ENV=production
LOG_LEVEL=info
```

### Portas publicadas em produção

O `docker-compose.prod.yml` **não** publica o Postgres nem o Redis: só a rede interna do Compose os alcança. Ele ainda
publica o backend (`3001`) e o frontend (`3000`) direto, contornando o nginx (rate limit, headers e TLS), e o nginx
(`80`/`443`) está sob o profile `nginx-optional`. Despublicar `3000`/`3001` e tornar o nginx padrão é o grupo 4 de
`openspec/changes/harden-compose-network-exposure`, que só pode ir depois de o TLS estar ativo no nginx
(`ssl_certificate` está comentado em `nginx.conf`; o certificado é ação HUMANA). Até lá, restrinja `3000`/`3001` no
firewall do host ou do provedor ao que realmente precisa alcançá-las. Confira o estado com
`bash scripts/check-compose-exposure.sh` (a pendência aparece como AVISO).

### `TRUST_PROXY_HOPS` (IP real do cliente)

Padrão `0`: o backend vê o IP do nginx, e o rate limit por IP vira um balde único. Valores: `1` atrás do nginx;
`2` com CDN/balanceador na frente do nginx (valor a menos devolve o IP do balanceador).

**Precondição obrigatória:** só defina `TRUST_PROXY_HOPS=1` em produção **depois** de fechar a porta 3001 ao público
(só o nginx alcança o backend). Com a 3001 publicada, o cliente forja `X-Forwarded-For` e ganha um balde de rate
limit novo a cada requisição, furando todo limite por IP.

Ordem: `fix-prod-compose-runtime` → `harden-compose-network-exposure` grupos 1-3 → `harden-containers-and-nginx` →
`harden-compose-network-exposure` grupo 4 (só o nginx publica porta) → `TRUST_PROXY_HOPS=1`. Confira com
`grep -n ports docker-compose.prod.yml` antes de ligar.

### Gerar Secrets Seguros

```bash
# JWT Secret (32+ caracteres)
openssl rand -base64 32

# Outro formato
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Ou use um gerador online confiável
```

## 📊 Monitoramento

### Health Checks

```bash
# Frontend
curl https://app.example.com

# Backend
curl https://api.example.com/api/v1/status

# Database
docker-compose -f docker-compose.prod.yml exec postgres pg_isready
```

### Logs

```bash
# Todos os logs
docker-compose -f docker-compose.prod.yml logs

# Logs em tempo real
docker-compose -f docker-compose.prod.yml logs -f

# Logs de serviço específico
docker-compose -f docker-compose.prod.yml logs -f backend

# Últimas 100 linhas
docker-compose -f docker-compose.prod.yml logs --tail 100
```

### Métricas

```bash
# CPU e Memória
docker stats

# Disco
du -sh /var/lib/docker/volumes/*

# Network
docker-compose -f docker-compose.prod.yml exec backend curl localhost:3001/api/v1/status
```

### APM e Monitoring

Configure em `.env.production`:

```env
# Sentry (error tracking)
SENTRY_DSN="https://xxxxx@xxxxx.ingest.sentry.io/xxxxx"

# New Relic (opcional)
NEW_RELIC_LICENSE_KEY="your_key"

# DataDog (opcional)
DD_API_KEY="your_key"
```

## 💾 Dados persistentes, backup e restauração

> **Versão do Postgres: 15 em todo lugar** (dev, staging, produção e CI). Quem já tinha o volume de dev criado com
> Postgres 16 não consegue subir o 15 sobre ele (`database files are incompatible with server`): faça um
> `pg_dump` do banco de dev, recrie o volume de dev (`docker compose down -v` é decisão sua, só em dev) e restaure.
> Subir produção para 16 exigiria `pg_upgrade` ou dump/restore planejado; não é só trocar a tag.

Volumes nomeados do `docker-compose.prod.yml` (sobrevivem a `up --build` e à recriação dos containers):

| Volume            | Conteúdo                                                                 |
| ----------------- | ------------------------------------------------------------------------ |
| `postgres_data`   | banco de dados                                                           |
| `backend_uploads` | avatares enviados (`/app/packages/backend/uploads`, usado por `avatar-storage.service.ts`) |

Perder o volume (ou `down -v`) apaga os dados; por isso o banco precisa de backup restaurável.

```bash
# Backup (pg_dump -Fc dentro do container `postgres`)
make backup ARQUIVO=backups/db-$(date +%Y%m%d-%H%M).dump
# ou: bash scripts/db-backup.sh backup backups/db-AAAAMMDD.dump

# Restauração (pg_restore --clean --if-exists: SOBRESCREVE o banco alvo)
make restore ARQUIVO=backups/db-AAAAMMDD.dump CONFIRM_RESTORE=yes
```

O script lê `POSTGRES_USER`/`POSTGRES_DB` do próprio container e descarta o arquivo se o `pg_dump` falhar ou sair
vazio. Os uploads não entram no `pg_dump`: copie o volume `backend_uploads` à parte (por exemplo
`docker run --rm -v <projeto>_backend_uploads:/data -v "$PWD/backups":/out alpine tar czf /out/uploads.tgz -C /data .`).

**Sem porta do Postgres no host.** `pg_dump` e `psql` rodam dentro do container, por `exec` (é o que o
`scripts/db-backup.sh` já faz). Para acesso remoto use túnel SSH até o host e `exec` lá, ou um
`docker-compose.override.yml` local, **não versionado**, com `127.0.0.1:5432:5432` (nunca `0.0.0.0`).

```bash
docker-compose -f docker-compose.prod.yml exec postgres psql -U postgres -d feedback_db
docker-compose -f docker-compose.prod.yml exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > backup.dump
```

**Banco que já está em uso (volume `postgres_data` existente): ação HUMANA.** O Postgres só aplica `POSTGRES_PASSWORD`
quando inicializa um volume vazio: trocar a variável não muda a senha já gravada e o backend deixa de conectar. Antes de
reiniciar o stack com a senha nova, troque-a no próprio banco. Com o valor novo já em `POSTGRES_PASSWORD`
(`.env.production`), a senha vai por stdin, fora da linha de comando (troque `postgres` pelo seu `POSTGRES_USER`):

```bash
NOVA=$(grep '^POSTGRES_PASSWORD=' .env.production | cut -d= -f2- | tr -d '"')
printf "ALTER USER postgres PASSWORD '%s';\n" "$NOVA" | docker-compose -f docker-compose.prod.yml exec -T postgres psql -U postgres -d feedback_db
```

Depois confira `docker-compose -f docker-compose.prod.yml exec backend wget -qO- http://127.0.0.1:3001/api/v1/status`
com `"database":"up"`. Nunca use `down -v` para "resolver" isso: apaga os dados. Se este host já rodava o stack **sem** o
`.env.production`, confira também o nome do projeto: `COMPOSE_PROJECT_NAME` (no exemplo, `feedback-prod`) prefixa os
volumes, e com outro nome o Compose cria volumes novos e vazios (`docker volume ls | grep postgres_data`).

**Teste o procedimento contra um banco descartável, nunca contra produção:**

```bash
# 1. Postgres descartável de teste (mesma versão maior do compose: 15)
docker run -d --rm --name pg-backup-test -e POSTGRES_USER=test -e POSTGRES_PASSWORD=test -e POSTGRES_DB=test postgres:15-alpine
docker exec pg-backup-test sh -c 'until pg_isready -U test -d test; do sleep 1; done'
docker exec pg-backup-test psql -U test -d test -c "CREATE TABLE t(id int); INSERT INTO t VALUES (1),(2),(3);"

# 2. Backup e restore apontando o script para o container de teste
DB_BACKUP_CONTAINER=pg-backup-test bash scripts/db-backup.sh backup /tmp/pg-test.dump
docker exec pg-backup-test psql -U test -d test -c "DROP TABLE t;"
CONFIRM_RESTORE=yes DB_BACKUP_CONTAINER=pg-backup-test bash scripts/db-backup.sh restore /tmp/pg-test.dump

# 3. Esperado: 3 linhas de volta
docker exec pg-backup-test psql -U test -d test -c "SELECT count(*) FROM t;"
docker stop pg-backup-test
```

## 🔄 Atualizar Produção

### Deploy de Nova Versão

```bash
# 1. SSH na VPS
ssh root@seu_servidor_ip
cd /opt/projeto-feedback-prod

# 2. Pull latest code
git pull origin main

# 3. Atualizar variáveis se necessário
nano .env.production

# 4. Rebuild e restart
docker-compose -f docker-compose.prod.yml down
docker-compose -f docker-compose.prod.yml build
docker-compose -f docker-compose.prod.yml up -d

# 5. Migrations: o serviço `migrate` já rodou `prisma migrate deploy` antes do backend subir (passo 4).
#    Falha de migração = `up -d` com código de saída diferente de zero e backend parado.
docker-compose -f docker-compose.prod.yml logs migrate

# 6. Verificar status
docker-compose -f docker-compose.prod.yml ps
```

### Rodar a partir de uma imagem publicada e rollback manual

O workflow `backend-deploy.yml` publica a imagem do backend no GHCR (`ghcr.io/<owner>/<repo>-backend`, tags de
branch, `<branch>-<sha>`, semver e `latest` na `main`). Por padrão o `docker-compose.prod.yml` continua buildando do
código-fonte; o override `docker-compose.prod.image.yml` troca `backend` **e** `migrate` por uma imagem publicada
(os dois usam a mesma imagem; o frontend não tem imagem publicada e continua com `build:`). Requer Docker Compose
2.24 ou mais novo.

```bash
# Subir uma versão publicada (use a tag imutável <branch>-<sha> ou um digest, não `latest`)
export BACKEND_IMAGE=ghcr.io/odilonskt/sil-backend:main-<sha>
docker compose -f docker-compose.prod.yml -f docker-compose.prod.image.yml pull backend migrate
docker compose -f docker-compose.prod.yml -f docker-compose.prod.image.yml up -d

# Rollback: aponte BACKEND_IMAGE para a tag/digest anterior conhecida e suba de novo
export BACKEND_IMAGE=ghcr.io/odilonskt/sil-backend:main-<sha-anterior>
docker compose -f docker-compose.prod.yml -f docker-compose.prod.image.yml up -d
```

- Anote a tag/digest em uso a cada deploy (é o que torna o rollback possível). Tags anteriores ficam na página de
  Packages do repositório no GitHub ou em `gh api /user/packages/container/<nome>/versions`.
- `migrate` roda `prisma migrate deploy` com o código da imagem escolhida. Migrations são só para frente: voltar a
  imagem **não** desfaz uma migration já aplicada. Se a versão nova tiver uma migration destrutiva, restaure o
  backup do banco (seção acima) em vez de apenas trocar a tag.
- O deploy automático em si (CI conectando num host, trocando a tag e rodando healthcheck) **não existe**: depende de
  o dono definir host, secrets e ambiente com aprovação (#55).

### Zero-Downtime Deploy (Avançado)

```bash
# 1. Manter containers antigos rodando
# 2. Build e testar novos containers
# 3. Trocar de porta
# 4. Load balancer redireciona tráfego
# 5. Matar containers antigos

# Implementação depende de sua infraestrutura
```

## 🚨 Troubleshooting

### Erro: "can't connect to database"

```bash
# Verificar se database está rodando
docker-compose -f docker-compose.prod.yml ps

# Ver logs do database
docker-compose -f docker-compose.prod.yml logs postgres

# Verificar variável DATABASE_URL
docker-compose -f docker-compose.prod.yml exec backend env | grep DATABASE_URL

# Testar conexão
docker-compose -f docker-compose.prod.yml exec postgres pg_isready
```

### Erro: "redis: down" no `/api/v1/status`

```bash
# Verificar se o Redis está rodando e saudável
docker-compose -f docker-compose.prod.yml ps redis

# Ver logs do Redis
docker-compose -f docker-compose.prod.yml logs redis

# Testar diretamente (Redis não tem porta publicada no host; use exec)
docker-compose -f docker-compose.prod.yml exec redis redis-cli ping
```

### Erro: "Port 3000/3001 already in use"

```bash
# Verificar processo
lsof -i :3000
lsof -i :3001

# Matar processo
kill -9 <PID>

# Ou mudar porta em .env.production
sed -i 's/3000/3002/' .env.production
```

### Erro: "JWT token invalid"

```bash
# JWT_SECRET foi alterado?
# Usuários precisam fazer login novamente

# Verificar se JWT_SECRET está definido
docker-compose -f docker-compose.prod.yml exec backend env | grep JWT_SECRET

# Se vazio, adicionar em .env.production
# Depois rebuild
```

### Erro: "Image not found"

```bash
# Rebuild images
docker-compose -f docker-compose.prod.yml build --no-cache

# Ou remove e rebuild
docker system prune -a
docker-compose -f docker-compose.prod.yml build
```

### Performance Ruim

```bash
# Verificar recursos
docker stats

# Aumentar limites em docker-compose.prod.yml
# deploy.resources.limits

# Restart
docker-compose -f docker-compose.prod.yml down
docker-compose -f docker-compose.prod.yml up -d
```

## 📧 E-mail

Configure `SMTP_*` e `MAIL_FROM` no ambiente do servidor e publique SPF, DKIM e DMARC do subdomínio de envio antes de
ligar o envio real: veja [EMAIL_DNS.md](EMAIL_DNS.md).

## 📋 Checklist Pré-Deploy

- [ ] Testar localmente (`make dev`)
- [ ] Verificar testes passam (`make test`)
- [ ] Verificar lint (`make lint`)
- [ ] Variáveis de ambiente configuradas
- [ ] JWT_SECRET é forte (32+ chars)
- [ ] DATABASE_URL correto e testado
- [ ] `FRONTEND_URL`, `API_BASE_URL`, `CORS_ORIGINS`, `REDIS_URL` e `CREDENTIAL_ENCRYPTION_KEY` (32+ bytes) definidas: sem elas o backend não sobe
- [ ] SSL/TLS certificado válido
- [ ] Backup configurado (comando manual `make backup` disponível; agendamento automático ainda é item futuro) e restauração testada em banco descartável
- [ ] Logs centralizados
- [ ] Monitoramento ativo
- [ ] Health checks configurados
- [ ] Rate limiting ativo
- [ ] Testes E2E passam
- [ ] Documentação atualizada

## 🎯 Próximos Passos

1. **Monitoramento**: Configure alertas para falhas
2. **Backup**: Automatize backups do banco de dados
3. **CDN**: Configure CDN para assets estáticos
4. **Email**: Configure SMTP para notificações
5. **Analytics**: Integre Google Analytics ou alternativa
6. **Logging**: Configure ELK Stack ou Datadog

## 📚 Referências

- [Docker Documentation](https://docs.docker.com)
- [Docker Compose Documentation](https://docs.docker.com/compose)
- [NestJS Deployment](https://docs.nestjs.com/deployment)
- [Next.js Deployment](https://nextjs.org/docs/deployment)
- [Nginx Documentation](https://nginx.org/en/docs)
- [Certbot Documentation](https://certbot.eff.org/docs)

## 📞 Suporte

Para problemas com deploy:

1. Verifique logs: `docker-compose -f docker-compose.prod.yml logs -f`
2. Consulte [TROUBLESHOOTING.md](TROUBLESHOOTING.md) (se existir)
3. Abra uma issue no repositório
4. Contacte DevOps team
