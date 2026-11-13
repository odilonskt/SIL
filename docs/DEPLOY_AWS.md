# Backend na AWS: checklist

O que muda ao rodar o backend (`packages/backend/Dockerfile`, alvo `production`) na AWS, seja ECS/Fargate, EC2 ou
App Runner. Frontend: [DEPLOY_CLOUDFLARE.md](DEPLOY_CLOUDFLARE.md). Ordem geral do lançamento: [GO_LIVE.md](GO_LIVE.md).

## Deploy automático

`.github/workflows/deploy-aws.yml` sobe na EC2 (via SSM, sem SSH) a imagem `main-<sha>` assim que "Backend - Publicar
imagem" termina na main; rollback é rodar o workflow à mão com a tag anterior. Variáveis do environment `production`:
`AWS_REGION`, `AWS_ROLE_ARN` (role OIDC com `ssm:SendCommand` na instância), `AWS_INSTANCE_ID`, `AWS_APP_DIR` e,
opcional, `API_URL`.

## Imagem e migração

- Imagem: `docker build -f packages/backend/Dockerfile --target production .` a partir da raiz, ou a publicada pelo
  workflow "Backend - Publicar imagem" em `ghcr.io/odilonskt/sil-backend:main-<sha>` (copie para o ECR se preferir).
- Antes de a versão nova receber tráfego: snapshot do RDS e uma tarefa avulsa com a mesma imagem e o comando
  `npx prisma migrate deploy`. Nunca `migrate dev` nem `reset`.
- Porta `3001`; health check do target group em `GET /api/v1/status`.

## Variáveis (Secrets Manager ou SSM, nunca na imagem)

- O boot falha sem: `NODE_ENV=production`, `DATABASE_URL`, `JWT_SECRET` (use 32+ caracteres) e, se houver
  `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` (32+).
- Sem erro no boot, mas quebram em produção se faltarem: `REDIS_URL` (cai em `localhost:6379`: filas e rate limit
  param), `CREDENTIAL_ENCRYPTION_KEY` (sem ela o cadastro de canais é recusado), `FRONTEND_URL` (CORS, links de e-mail),
  `API_BASE_URL` (webhooks), chaves e `*_WEBHOOK_SECRET` de pagamento, `SMTP_*`.
- Lista completa: `packages/backend/src/config/env.schema.ts` e [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md).

## Dados

- **RDS PostgreSQL 15** (a mesma versão do CI e do compose). `DATABASE_POOL_MAX` (padrão 10) × número de tarefas tem
  de ficar abaixo do `max_connections` da instância.
- **ElastiCache Redis** com parameter group `maxmemory-policy noeviction`: o padrão da AWS (`volatile-lru`) pode
  apagar jobs do BullMQ. Com criptografia em trânsito, a URL é `rediss://`.
- **Avatares** vão para o disco do container (`/app/packages/backend/uploads`). No Fargate esse disco some a cada
  deploy: monte um EFS ali (access point com uid/gid 1000, o usuário `node` da imagem depois do #446) ou use uma
  única EC2 com EBS. Com mais de uma tarefa, só EFS.

## Rede e segurança

- Atrás de um ALB: `TRUST_PROXY_HOPS=1` (CloudFront + ALB: `2`). O security group das tarefas só aceita tráfego do
  security group do ALB; se a porta 3001 ficar exposta, qualquer um forja `X-Forwarded-For` e fura o limite por IP.
- **IMDSv2 obrigatório** (hop limit 1) em EC2, e role da tarefa com o mínimo de permissão: é o que impede SSRF de
  virar credencial da AWS (a barreira de saída do #444, issue #28, bloqueia `169.254.0.0/16`).
- Os workers do BullMQ rodam no mesmo processo da API: mantenha no mínimo uma tarefa sempre de pé (sem escalar a zero).
- TLS no ALB (certificado do ACM) em `api.<dominio>`, no mesmo domínio do frontend (`app.<dominio>`): o cookie de
  login é `sameSite: strict`.

## Depois do primeiro deploy

- Reapontar os webhooks para a `API_BASE_URL` nova: Mercado Pago, Telegram (`setWebhook` com o
  `TELEGRAM_WEBHOOK_SECRET`) e Discord ([TELEGRAM_DISCORD_SETUP.md](TELEGRAM_DISCORD_SETUP.md)).
- Alarme no CloudWatch para o health check e para erro 5xx do ALB; logs da tarefa no CloudWatch Logs.
- Fumaça: login, `GET /api/v1/auth/me`, uma listagem e uma publicação de teste em canal próprio.
