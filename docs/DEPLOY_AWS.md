# Deploy na AWS (backend + frontend no ECS Fargate)

Toda a produção roda na AWS: backend e frontend como serviços ECS Fargate atrás de um único ALB, imagens no ECR, DNS no
Route 53. Publicar é o workflow **Deploy (AWS)** (`.github/workflows/deploy.yml`): roda sozinho a cada push na `main` (merge de
`release/*` ou `hotfix/*`) quando a variável de repositório `DEPLOY_ENABLED` é `true` (interruptor; desligue para pausar), e
sempre pode ser disparado à mão em Actions. O environment `production` ainda pede aprovação de um revisor. Ordem geral do lançamento:
[GO_LIVE.md](GO_LIVE.md).

## O que o workflow faz

1. Valida `NEXT_PUBLIC_API_URL` (`scripts/deploy-frontend.sh`: recusa vazia ou localhost).
2. Builda as duas imagens (`packages/*/Dockerfile`, alvo `production`) e publica no ECR com a tag = SHA do commit.
3. Cria uma revisão da task definition atual de cada serviço trocando **só a imagem** (secrets, roles e logs ficam na
   AWS).
4. Snapshot do RDS (`pre-deploy-<sha>-<epoch>`), depois uma tarefa avulsa com `npx prisma migrate deploy`. Se a
   migração falhar, nada é publicado.
5. Atualiza o backend, espera ficar estável, depois o frontend; por fim a fumaça (`scripts/smoke-frontend.sh`).

Rollback: `aws ecs update-service --task-definition <revisão anterior>` (as revisões e as imagens antigas ficam).
Migração que estragou dado: restaurar o snapshot do passo 4.

## Uma vez: infraestrutura (a dona sobe)

**ECR**: repositórios `sil-backend` e `sil-frontend` com **tag immutability** e scan on push ligados, e lifecycle
policy mantendo as últimas ~30 imagens.

**Acesso do GitHub, sem chave fixa (OIDC)**: identity provider `token.actions.githubusercontent.com` (audience
`sts.amazonaws.com`) e uma role `sil-github-deploy` cuja trust policy só aceita
`repo:odilonskt/SIL:environment:production` na claim `sub`. Permissões mínimas:

- `ecr:GetAuthorizationToken` (`*`); push (`ecr:BatchCheckLayerAvailability`, `InitiateLayerUpload`, `UploadLayerPart`,
  `CompleteLayerUpload`, `PutImage`, `BatchGetImage`) só nos dois repositórios.
- `ecs:DescribeServices`, `DescribeTaskDefinition`, `RegisterTaskDefinition`, `RunTask`, `DescribeTasks`,
  `UpdateService` no cluster; `iam:PassRole` **só** para a execution role e a task role das tarefas.
- `rds:CreateDBSnapshot`, `rds:DescribeDBSnapshots` na instância de produção.

No GitHub, environment `production` com **required reviewers** (ninguém publica sozinho) e restrito à branch `main`.
Variáveis (vars, nenhuma é segredo): `AWS_REGION`, `AWS_DEPLOY_ROLE_ARN`, `ECS_CLUSTER`, `ECS_BACKEND_SERVICE`,
`ECS_FRONTEND_SERVICE`, `ECS_SUBNETS` (subnets privadas, separadas por vírgula), `ECS_SECURITY_GROUP` (o das tarefas do
backend), `RDS_INSTANCE_ID`, `NEXT_PUBLIC_API_URL` (`https://api.<dominio>`), `FRONTEND_URL` (`https://app.<dominio>`).
Os secrets antigos `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID` podem ser apagados.

**Rede**: VPC com subnets públicas (só o ALB) e privadas (tarefas, RDS, Redis). Tarefas sem IP público
(`assignPublicIp=DISABLED`); saída por NAT gateway (webhooks, e-mail, marketplaces) e VPC endpoints de ECR, S3, Logs e
Secrets Manager para não passar isso pela internet.

**ECS**: um cluster, dois serviços Fargate, cada um com uma task definition inicial já criada à mão (o workflow só gera
revisões). Nos dois serviços: `deploymentCircuitBreaker` com `rollback: true`, mínimo de 1 tarefa,
`readonlyRootFilesystem` onde der e logs no CloudWatch Logs.

- Backend: porta `3001`, health check do target group em `GET /api/v1/status`.
- Frontend: porta `3000`, health check em `GET /`. Variáveis em runtime: só `NODE_ENV=production`; a URL da API é
  embutida no build.

**ALB**: listener 443 com certificado do ACM (`app.<dominio>` e `api.<dominio>`), regra por host: `api.*` → backend,
`app.*` → frontend; listener 80 só redireciona para 443. Security policy TLS 1.2+ (`ELBSecurityPolicy-TLS13-1-2-2021-06`).
Recomendado: AWS WAF no ALB com o managed rule set comum e rate limit por IP.

**Security groups**: ALB aceita 80/443 da internet; tarefas aceitam só do SG do ALB (3000/3001); RDS (5432) e Redis
(6379) aceitam só do SG das tarefas do backend (a tarefa de migração usa o mesmo).

## Backend: o que muda na AWS

- **Variáveis no Secrets Manager ou SSM, nunca na imagem nem nas vars do GitHub**, referenciadas na task definition
  (`secrets`); a execution role só lê esses ARNs.
- O boot falha sem: `NODE_ENV=production`, `DATABASE_URL`, `JWT_SECRET` (32+ caracteres), `JWT_COOKIE_ENCRYPTION_KEY` (32+) e, se houver
  `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` (32+).
- Sem erro no boot, mas quebram em produção se faltarem: `REDIS_URL` (cai em `localhost:6379`: filas e rate limit
  param), `CREDENTIAL_ENCRYPTION_KEY` (sem ela o cadastro de canais é recusado), `FRONTEND_URL` (CORS, links de e-mail),
  `API_BASE_URL` (webhooks), chaves e `*_WEBHOOK_SECRET` da Stripe, `SMTP_*`.
- Lista completa: `packages/backend/src/config/env.schema.ts` e [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md).
- `TRUST_PROXY_HOPS=1` (atrás só do ALB). Se a porta 3001 ficar exposta fora do ALB, qualquer um forja
  `X-Forwarded-For` e fura o limite por IP.
- Task role com o mínimo (nenhuma permissão, se o app não chama a AWS): é o que impede SSRF de virar credencial
  (a barreira de saída do #444 bloqueia `169.254.0.0/16`).
- Os workers do BullMQ rodam no mesmo processo da API: mínimo de uma tarefa sempre de pé.
- O cookie de login é `sameSite: strict`: frontend e API precisam ficar no mesmo domínio (`app.` e `api.<dominio>`).

## Segredos (bots, Stripe, pagamentos): conceito

| Onde | O que guarda |
| --- | --- |
| `.env` local | só desenvolvimento, com chaves de **teste** (Stripe `sk_test_`, bots de teste). Nunca commitado, nunca com chave live. |
| AWS Secrets Manager (`sil/prod/app`) | produção: `JWT_SECRET`, `JWT_COOKIE_ENCRYPTION_KEY`, `CREDENTIAL_ENCRYPTION_KEY`, tokens dos bots (Telegram, Discord), `TELEGRAM_WEBHOOK_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `DATABASE_URL`, `REDIS_URL`, `SMTP_USER`, `SMTP_PASSWORD`, `GEMINI_API_KEY`. Injetados na tarefa pela task definition (`secrets`). |
| GitHub (vars) | só identificadores não secretos (ARNs, nomes, URLs). Nenhum segredo de aplicação. |

Variáveis **não secretas** vão direto na task definition do backend: `NODE_ENV=production`, `TRUST_PROXY_HOPS=1`,
`API_BASE_URL=https://api.<dominio>`, `FRONTEND_URL=https://app.<dominio>`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`,
`MAIL_FROM` (o `EMAIL_PROVIDER` só aceita `smtp`; Amazon SES funciona pela interface SMTP).

Regras: a execution role lê só o ARN desse segredo; a imagem não contém segredo; Stripe live e test nunca se misturam
(o webhook secret é do endpoint live); chave Stripe restrita ao que o app usa; rotacione tokens de bot e chaves da Stripe
se houver suspeita de vazamento (a `CREDENTIAL_ENCRYPTION_KEY` **não** rotaciona sem migrar as credenciais já salvas).
O wizard `scripts/wizard-aws-migracao.sh` cadastra tudo com entrada oculta, sem deixar o valor em disco nem na linha de comando.

## Dados

- **RDS PostgreSQL 15** (a mesma versão do CI e do compose), Multi-AZ, criptografado (KMS), sem acesso público,
  backup automático ligado e deletion protection. `DATABASE_POOL_MAX` (padrão 10) × número de tarefas abaixo do
  `max_connections`.
- **ElastiCache Redis** com parameter group `maxmemory-policy noeviction` (o padrão `volatile-lru` pode apagar jobs do
  BullMQ), criptografia em trânsito (URL `rediss://`) e AUTH token.
- **Avatares** vão para `/app/packages/backend/uploads`, que some a cada deploy no Fargate: monte um **EFS**
  criptografado ali (access point com uid/gid 1000, o usuário `node` da imagem).

## DNS: Cloudflare → Route 53

1. Crie a hosted zone do domínio no Route 53 e **copie todos os registros** da Cloudflare (MX, TXT de SPF/DKIM/DMARC e
   verificações; sem eles o e-mail para). Exporte a zona na Cloudflare (DNS → Export) e compare linha a linha.
2. Baixe o TTL dos registros na Cloudflare para 300 s um dia antes.
3. Registros novos: `app` e `api` como **alias A/AAAA** para o ALB; validação do certificado do ACM por DNS.
4. Troque os nameservers no registrador para os quatro da hosted zone. Se DNSSEC estiver ligado na Cloudflare,
   **desligue no registrador antes** e reative pelo Route 53 depois, senão o domínio para de resolver.
5. Só remova a zona e o Worker `sil-frontend` da Cloudflare depois de `dig NS <dominio>` mostrar o Route 53 e a fumaça
   passar.

## Depois do primeiro deploy

- Reapontar os webhooks para a `API_BASE_URL` nova: Telegram (`setWebhook` com o
  `TELEGRAM_WEBHOOK_SECRET`) e Discord ([TELEGRAM_DISCORD_SETUP.md](TELEGRAM_DISCORD_SETUP.md)).
- Alarmes no CloudWatch: health check dos dois target groups, 5xx do ALB, CPU/memória dos serviços, armazenamento do
  RDS. GuardDuty e CloudTrail ligados na conta; billing alarm.
- Fumaça manual: login, `GET /api/v1/auth/me`, uma listagem e uma publicação de teste em canal próprio.

## Variáveis de ambiente de produção, por grupo (backend)

Fonte: `packages/backend/src/config/env.schema.ts` (Zod). Valores reais só no cofre (AWS Secrets Manager) e nunca no repositório, em issue ou em log.
"Obrigatória" quer dizer que o backend não sobe em `NODE_ENV=production` sem ela.

| Grupo | Variável | Produção | Observação |
|---|---|---|---|
| Base | `NODE_ENV` | Obrigatória | `production` |
| Base | `FRONTEND_URL`, `API_BASE_URL` | Recomendada | URLs públicas (links, CORS, redirecionamentos) |
| Base | `PORT`, `LOG_LEVEL`, `JWT_EXPIRATION` | Opcional | Têm padrão |
| Banco | `DATABASE_URL` | Obrigatória | Conexão com TLS (RDS). `DATABASE_POOL_*` são opcionais |
| Banco | `REDIS_URL` | Recomendada | Filas (BullMQ), bloqueio de login e limites. Sem ela, nada disso funciona entre instâncias |
| Segurança | `JWT_SECRET` | Obrigatória | 16 ou mais caracteres; use 32+ |
| Segurança | `JWT_COOKIE_ENCRYPTION_KEY` | Obrigatória | Sela os cookies de sessão |
| Segurança | `CREDENTIAL_ENCRYPTION_KEY` | Obrigatória | 32 ou mais caracteres. Cifra credenciais de canais, TOTP, tag de afiliado e sessão do Baileys |
| Segurança | `LOG_PII_HMAC_KEY` | Obrigatória | 32 ou mais caracteres (`openssl rand -hex 32`). Hash do e-mail nos logs e na fila |
| Segurança | `TRUST_PROXY_HOPS` | Recomendada | `1` atrás do nginx ou do ALB, com a porta 3001 fechada ao público |
| Google OAuth2 | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL` | Opcionais no schema | Sem elas o login com Google fica desligado. Se o produto oferece esse login, defina as três |
| Stripe | `STRIPE_SECRET_KEY` | Opcional | Sem ela não há cobrança |
| Stripe | `STRIPE_WEBHOOK_SECRET` | Obrigatória se houver `STRIPE_SECRET_KEY` | Valida a assinatura do webhook |
| Stripe | `STRIPE_ENABLED_CURRENCIES`, `STRIPE_TAX_ENABLED`, `STRIPE_CHECKOUT_TTL_MINUTES`, `STRIPE_WEBHOOK_TOLERANCE_SECONDS` | Opcionais | Têm padrão |
| IA | `GEMINI_API_KEY` | Opcional | Sem ela a geração de texto com IA fica desligada |
| IA | `GEMINI_CONTENT_MODEL`, `AI_*` (limite por minuto, cache, tokens, prazo, teto de custo) | Opcionais | Têm padrão; `AI_COST_CEILING_CENTS` não tem teto se faltar |
| Bots | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` | Opcionais | Sem o token, o canal Telegram fica desligado |
| Bots | `TELEGRAM_WEBHOOK_SECRET` | Obrigatória se houver `TELEGRAM_BOT_TOKEN` | Mínimo definido no schema |
| Bots | `DISCORD_BOT_TOKEN`, `DISCORD_APPLICATION_ID`, `DISCORD_PUBLIC_KEY`, `DISCORD_INVITE_URL` | Opcionais | Sem o token, o canal Discord fica desligado |
| Bots | `ZAPI_*` (horário, intervalos e tetos anti-banimento do WhatsApp por Baileys) | Opcionais | Têm padrão (`docs/ZAPI_WHATSAPP_GROUPS.md`) |
| E-mail | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM*` | Opcionais no schema | Sem SMTP não saem e-mails de verificação nem recuperação de senha |
| Deploy | Variáveis do GitHub Actions (`DEPLOY_ENABLED` e as da AWS) | Fora do backend | Ver "O que o workflow faz" acima; o deploy automático fica desligado sem `DEPLOY_ENABLED` |

As demais variáveis (`MONITOR_*`, `SCAN_*`, `COMPOSER_*`, `ANALYTICS_*`, `BILLING_*`, `PRODUCT_*`, `HTTP_FETCH_TIMEOUT_MS`) são ajustes finos com padrão e não precisam ir ao cofre.
Lista completa e exemplos: `docs/ENVIRONMENT_VARIABLES.md`.
