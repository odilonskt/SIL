# 🚀 Guia de Deployment - Vercel + Backend

Este documento descreve como configurar e fazer deploy da aplicação na Vercel com CI/CD automático.

## 📋 Requisitos

- Conta [Vercel](https://vercel.com) (gratuita ou paga)
- Repositório GitHub
- Node.js 20+
- Yarn 1.22.22+

## 🚀 Configuração Inicial

### 1. Preparar Repositório no GitHub

```bash
# Certifique-se que está na branch main
git checkout main

# Push das alterações
git push origin main
```

### 2. Conectar Repositório no Vercel

1. Acesse [vercel.com/dashboard](https://vercel.com/dashboard)
2. Clique em **"Add New"** → **"Project"**
3. Selecione seu repositório GitHub
4. Configure:
   - **Root Directory**: `packages/frontend`
   - **Build Command**: `yarn build`
   - **Install Command**: `yarn install --frozen-lockfile`
   - **Output Directory**: `.next`

### 3. Configurar Variáveis de Ambiente

#### 3.1 No Vercel Dashboard

1. Vá para **Settings** → **Environment Variables**
2. Adicione as variáveis (veja `.env.example`):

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

#### 3.2 No GitHub (para CI/CD)

1. Vá para **Settings** → **Secrets and variables** → **Actions**
2. Adicione os secrets:

```
VERCEL_ORG_ID=seu_org_id
VERCEL_PROJECT_ID=seu_project_id
VERCEL_TOKEN=seu_token
VERCEL_SCOPE=seu_username_ou_team
```

**Como obter esses valores:**

```bash
# Gerar token Vercel
vercel login
vercel link  # Isso gera os IDs do projeto

# O token pode ser gerado em: https://vercel.com/account/tokens
```

### 4. Configurar Secrets no GitHub

No GitHub, vá para **Settings** → **Secrets and variables** → **Actions** e adicione:

```
# Vercel
VERCEL_ORG_ID
VERCEL_PROJECT_ID
VERCEL_TOKEN
VERCEL_SCOPE

# Backend (if using external service like Railway)
RAILWAY_TOKEN
RENDER_API_KEY
DATABASE_URL
REDIS_URL
JWT_SECRET
STRIPE_SECRET_KEY
```

## 📁 Estrutura de Deployment

### Frontend (Vercel)
```
main branch
    ↓
GitHub Actions (test, lint, type-check)
    ↓
Deploy para Vercel (automático)
    ↓
Production (main) ou Preview (PRs)
```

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
4. Se passar, o Vercel criará um deployment **Preview**

### 3. Deploy para Production

**Automático ao fazer merge para `main`:**

```bash
# Fazer merge na main (via GitHub UI ou CLI)
git checkout main
git merge feature/minha-feature
git push origin main
```

O workflow `deploy.yml` roda automaticamente:
1. Tests/Lint/Type check
2. Build do frontend
3. Deploy para Vercel Production

### 4. Deploy para Staging

```bash
git push origin develop  # ou staging
```

Cria um deployment em `staging.seu-dominio.com`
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
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/db"

# ✅ Valores de produção
JWT_SECRET="gVkYp2s5v8x!@#$%^&*()_+-=[]{}ABC123XYZ789..."
DATABASE_URL="postgresql://prod_user:very_secure_password@db.example.com:5432/feedback_prod"
CORS_ORIGIN="https://app.example.com"
NEXT_PUBLIC_API_URL="https://api.example.com/api"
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
# Editar com valores reais

# 2. Build e Deploy
docker-compose -f docker-compose.prod.yml build
docker-compose -f docker-compose.prod.yml up -d

# 3. Executar migrations
docker-compose -f docker-compose.prod.yml exec backend npx prisma migrate deploy

# 4. Ver status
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
docker-compose -f docker-compose.prod.yml exec postgres psql -U postgres -d feedback_db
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
# Database (nunca expor publicamente!)
DATABASE_URL="postgresql://user:secret_pass@db.example.com:5432/feedback_prod"
POSTGRES_DB=feedback_prod
POSTGRES_USER=feedback_user
POSTGRES_PASSWORD=ultra_secret_password_min_32_chars

# Segurança (gerar com: openssl rand -base64 32)
JWT_SECRET="gVkYp2s5v8x!@#$%^&*()_+-=[]{}0000000000000"
JWT_EXPIRATION="7d"

# URLs
CORS_ORIGIN="https://app.example.com"
NEXT_PUBLIC_API_URL="https://api.example.com/api"

# Environment
NODE_ENV=production
NEXT_PUBLIC_ENV=production
LOG_LEVEL=info
```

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
curl https://api.example.com/api/health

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
docker-compose -f docker-compose.prod.yml exec backend curl localhost:3001/api/health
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

# 5. Migrations (se houver)
docker-compose -f docker-compose.prod.yml exec backend npx prisma migrate deploy

# 6. Verificar status
docker-compose -f docker-compose.prod.yml ps
```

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

## 📋 Checklist Pré-Deploy

- [ ] Testar localmente (`make dev`)
- [ ] Verificar testes passam (`make test`)
- [ ] Verificar lint (`make lint`)
- [ ] Variáveis de ambiente configuradas
- [ ] JWT_SECRET é forte (32+ chars)
- [ ] DATABASE_URL correto e testado
- [ ] CORS_ORIGIN configurado corretamente
- [ ] SSL/TLS certificado válido
- [ ] Backup automático configurado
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
