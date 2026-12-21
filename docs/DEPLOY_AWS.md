# Deploy na AWS (backend no ECS Fargate)

Na AWS roda **só o backend** (ECS Fargate atrás de um ALB, imagem no ECR, DNS no Route 53). O frontend roda na Cloudflare:
[DEPLOY_CLOUDFLARE.md](DEPLOY_CLOUDFLARE.md). Desenho: [ARQUITETURA.md](ARQUITETURA.md). Publicar é o workflow **Deploy**
(`.github/workflows/deploy.yml`), job `backend`: roda a cada push na `main` (merge de `release/*` ou `hotfix/*`) quando a
variável de repositório `DEPLOY_ENABLED` é `true`, e sempre pode ser disparado à mão em Actions (alvo `backend` ou `all`). O
environment `production` pede aprovação de um revisor antes de qualquer passo. Ordem geral do lançamento: [GO_LIVE.md](GO_LIVE.md).

## O que o workflow faz

1. Builda a imagem (`packages/backend/Dockerfile`, alvo `production`) e publica no ECR com a tag = SHA do commit. A tag é
   imutável: se ela já existe (reexecução do mesmo commit), o build e o push são pulados e a imagem existente é usada.
2. Cria uma revisão da task definition atual trocando **só a imagem** (secrets, roles e logs ficam na AWS).
3. Snapshot do RDS (`pre-deploy-<sha>-<epoch>`), depois uma tarefa avulsa com `npx prisma migrate deploy`. Se a
   migração falhar, nada é publicado.
4. Atualiza o backend, espera ficar estável e confere `GET /api/v1/status`. O job `frontend` (Cloudflare) só começa depois.

**O verde do workflow não prova que a revisão nova está no ar.** Se o container novo cair, o circuit breaker do ECS volta
sozinho para a revisão anterior, e o `GET /api/v1/status` do passo 4 passa batendo na revisão antiga. Depois de cada deploy,
confira que o serviço está na revisão que o workflow registrou (o log mostra `BACKEND_TD`):
`aws ecs describe-services --cluster sil --services sil-backend --query 'services[0].[taskDefinition,deployments[].rolloutState]'`.
Se voltou, leia o motivo em `/sil/backend` (CloudWatch). Caso conhecido: segredo novo no código sem mapeamento na task
definition (`LOG_PII_HMAC_KEY` derrubou a revisão 14).

Rollback: `aws ecs update-service --task-definition <revisão anterior>` (as revisões e as imagens antigas ficam).
Migração que estragou dado: restaurar o snapshot do passo 4.

## Uma vez: infraestrutura (a dona sobe)

**ECR**: repositório `sil-backend` com **tag immutability** e scan on push ligados, e lifecycle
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
`ECS_SUBNETS` (subnets privadas, separadas por vírgula), `ECS_SECURITY_GROUP` (o das tarefas do
backend), `RDS_INSTANCE_ID`, `API_ORIGIN` (`https://api.<dominio>`). A URL do front (`FRONTEND_URL`) é do environment `production-frontend` (DEPLOY_CLOUDFLARE.md).
No environment `production` (o do backend) não deve haver `CLOUDFLARE_*`: o token da Cloudflare fica só em `production-frontend`.

**Rede**: VPC com subnets públicas (só o ALB) e privadas (tarefas, RDS, Redis). Tarefas sem IP público
(`assignPublicIp=DISABLED`); saída por NAT gateway (webhooks, e-mail, marketplaces) e VPC endpoints de ECR, S3, Logs e
Secrets Manager para não passar isso pela internet.

**ECS**: um cluster, um serviço Fargate (backend) com uma task definition inicial já criada à mão (o workflow só gera
revisões). No serviço: `deploymentCircuitBreaker` com `rollback: true`, mínimo de 1 tarefa,
`readonlyRootFilesystem` onde der e logs no CloudWatch Logs.

- Backend: porta `3001`, health check do target group em `GET /api/v1/status/live` (liveness: sem banco nem Redis, para uma queda de dependência não reiniciar a única tarefa). `GET /api/v1/status` fica para readiness, alarmes e o passo 4 do deploy. **Ordem:** publique primeiro a imagem com `/status/live`, depois rode o `terraform apply`; invertido, o ALB recebe 404 e marca o alvo como não saudável.

**ALB**: listener 443 com certificado do ACM (`api.<dominio>`), regra por host `api.*` → backend (o resto responde 404); listener 80 só redireciona para 443. Security policy TLS 1.2+ (`ELBSecurityPolicy-TLS13-1-2-2021-06`).
Recomendado: AWS WAF no ALB com o managed rule set comum e rate limit por IP. Criar a ACL não a anexa: o plano precisa
incluir `aws_wafv2_web_acl_association.alb` e, depois do apply, confirme com `aws wafv2 get-web-acl-for-resource --resource-arn <arn do ALB>`.
**Idle timeout do ALB**: no mínimo 60 s (o padrão), idealmente 120 s, por causa da rota SSE do chat (`/chatbot`, resposta em
streaming que pode ficar sem bytes enquanto o modelo pensa; o teto da execução é 60 s). Custo: nenhum. Desfazer: voltar a 60 s.

**Security groups**: ALB aceita 80/443 da internet; tarefas aceitam só do SG do ALB (3000/3001); RDS (5432) e Redis
(6379) aceitam só do SG das tarefas do backend (a tarefa de migração usa o mesmo).

## Backend: o que muda na AWS

- **Variáveis no Secrets Manager ou SSM, nunca na imagem nem nas vars do GitHub**, referenciadas na task definition
  (`secrets`); a execution role só lê esses ARNs.
- O boot falha sem: `NODE_ENV=production`, `DATABASE_URL`, `JWT_SECRET` (32+ caracteres), `JWT_COOKIE_ENCRYPTION_KEY` (32+), `LOG_PII_HMAC_KEY` (32+, chave própria do HMAC que pseudonimiza e-mail em log) e, se houver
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
- O cookie de login é `sameSite: strict`: o navegador só fala com o Worker da Cloudflare, que repassa `/api/v1` ao ALB (DEPLOY_CLOUDFLARE.md).

## Segredos (bots, Stripe, pagamentos): conceito

| Onde | O que guarda |
| --- | --- |
| `.env` local | só desenvolvimento, com chaves de **teste** (Stripe `sk_test_`, bots de teste). Nunca commitado, nunca com chave live. |
| AWS Secrets Manager (`sil/prod/app`) | produção: `JWT_SECRET`, `JWT_COOKIE_ENCRYPTION_KEY`, `LOG_PII_HMAC_KEY`, `CREDENTIAL_ENCRYPTION_KEY`, tokens dos bots (Telegram, Discord), `TELEGRAM_WEBHOOK_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `DATABASE_URL`, `REDIS_URL`, `SMTP_USER`, `SMTP_PASSWORD`, `GEMINI_API_KEY`. Injetados na tarefa pela task definition (`secrets`). |
| GitHub (vars) | só identificadores não secretos (ARNs, nomes, URLs). Nenhum segredo de aplicação. |

Variáveis **não secretas** vão direto na task definition do backend: `NODE_ENV=production`, `TRUST_PROXY_HOPS=1`,
`API_BASE_URL=https://api.<dominio>`, `FRONTEND_URL=<URL do Worker>` (variável `frontend_url` do Terraform), `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`,
`MAIL_FROM` (o `EMAIL_PROVIDER` só aceita `smtp`; Amazon SES funciona pela interface SMTP).

Regras: a execution role lê só o ARN desse segredo; a imagem não contém segredo; Stripe live e test nunca se misturam
(o webhook secret é do endpoint live); chave Stripe restrita ao que o app usa; rotacione tokens de bot e chaves da Stripe
se houver suspeita de vazamento (a `CREDENTIAL_ENCRYPTION_KEY` rotaciona pelo procedimento abaixo, sem perder as credenciais já salvas).
O wizard `scripts/wizard-aws-migracao.sh` cadastra tudo com entrada oculta, sem deixar o valor em disco nem na linha de comando.

### Rotação da `CREDENTIAL_ENCRYPTION_KEY` (BR-SEC-009)

Os valores novos saem no formato `v1:iv:tag:dados`; o legado `iv:tag:dados` ainda abre. **Atenção:** a build anterior não lê o `v1`
(trata `v1` como IV). No deploy que introduz o formato, tasks antigas que convivem com as novas e um rollback para a revisão
anterior não decifram o que as novas gravaram: reconecte esses canais, ou faça antes um deploy só com o leitor dos dois
formatos e ligue a gravação `v1` num deploy seguinte. O backend cifra só com a chave
atual e decifra com a atual e, se ela não abrir, com a `CREDENTIAL_ENCRYPTION_KEY_PREVIOUS`.

Inventário do que a rotação precisa cobrir (toda a lista, não só os canais): credenciais de canal
(`SocialConnection.credential`), `User.twoFactorSecret` (`auth/two-factor.service.ts`), `MarketplaceTag.affiliateTag`
(`marketplace/marketplace-tags.service.ts`) e o estado de autenticação do WhatsApp (Baileys) guardado no Redis. Confirme no
código quais deles usam o `CredentialCryptoService` antes de começar e inclua qualquer armazém cifrado novo na lista.

1. Gere a nova chave (`openssl rand -hex 32`, 32+ caracteres) sem colar o valor em chat, issue ou log.
2. Antes de rotacionar, verifique que a revisão em execução da task tem o mapeamento da `CREDENTIAL_ENCRYPTION_KEY_PREVIOUS`
   (é opcional: sem ele a task passa no health check mas não decifra as credenciais antigas).
   No Secrets Manager (`sil/prod/app`): `CREDENTIAL_ENCRYPTION_KEY_PREVIOUS` = a chave que estava em uso;
   `CREDENTIAL_ENCRYPTION_KEY` = a nova. A `CREDENTIAL_ENCRYPTION_KEY_PREVIOUS` não está em `app_secret_keys`
   (`infra/terraform/sil-aws/variables.tf`): inclua-a na lista **depois** de criá-la no segredo, senão a task não sobe;
   só o Secrets Manager não injeta a variável no container. Faça o deploy (nova revisão da task definition). Daqui em diante tudo o que é
   gravado já usa a chave nova e as credenciais antigas continuam legíveis.
3. Regrave as credenciais antigas (`CredentialCryptoService.needsReencrypt` diz quais; não há job de migração ainda:
   cada canal se regrava ao ser reconectado, ou por script pontual revisado). Só depois disso a chave antiga pode sair.
4. Só remova a chave antiga depois de uma verificação completa de migração: todo armazém do inventário acima lido e sem
   nenhum valor que ainda dependa dela (`needsReencrypt` falso para todas as linhas; 2FA, tags e estado do WhatsApp
   decifrando só com a chave nova). Quando isso estiver confirmado, esvazie a `CREDENTIAL_ENCRYPTION_KEY_PREVIOUS` e faça novo deploy.
   Guarde a chave antiga até confirmar que nada falha ao decifrar; um erro "não pôde ser decifrada" nos logs de conexão
   de canal indica uma credencial que ainda dependia dela (recoloque a chave em `PREVIOUS`).

Perder a `CREDENTIAL_ENCRYPTION_KEY` sem backup torna as credenciais ilegíveis: os usuários precisam reconectar os canais.

## Dados

- **RDS PostgreSQL 15** (a mesma versão do CI e do compose), **instância única (Single-AZ)**, criptografado (KMS), sem
  acesso público, backup automático ligado e deletion protection. Multi-AZ fica para quando houver receita
  (`multi_az` em `data.tf`): hoje uma falha da zona derruba o banco até a restauração. A retenção do backup automático é
  de 1 dia enquanto a conta AWS está no plano gratuito (a AWS recusa mais com `FreeTierRestrictionError`); fora dele, use 7
  (`db_backup_retention_days` no `terraform.tfvars`). O snapshot `pre-deploy-*` do workflow não expira sozinho. `DATABASE_POOL_MAX` (padrão 10) × número de tarefas abaixo do
  `max_connections`.
- **ElastiCache Redis** com parameter group `maxmemory-policy noeviction` (o padrão `volatile-lru` pode apagar jobs do
  BullMQ), criptografia em trânsito (URL `rediss://`) e AUTH token.
- **Avatares** vão para `/app/packages/backend/uploads`, que some a cada deploy no Fargate: monte um **EFS**
  criptografado ali (access point com uid/gid 1000, o usuário `node` da imagem).
- **Artes do canvas** ficam em `/app/packages/backend/storage/canvas-uploads` (`CANVAS_UPLOAD_DIR`, privado). O Terraform monta o mesmo EFS ali por um segundo access point (`/canvas-uploads`, uid/gid 1000) e a task role do backend ganha `ClientMount`/`ClientWrite` só nos dois access points; as artes sobrevivem aos deploys. Como desfazer: remova o volume `canvas` e o access point (as artes voltam a sumir a cada deploy). Troca futura por S3 via `CanvasStorage`.

## DNS: Cloudflare → Route 53

1. Crie a hosted zone do domínio no Route 53 e **copie todos os registros** da Cloudflare (MX, TXT de SPF/DKIM/DMARC e
   verificações; sem eles o e-mail para). Exporte a zona na Cloudflare (DNS → Export) e compare linha a linha.
2. Baixe o TTL dos registros na Cloudflare para 300 s um dia antes.
3. Registro novo: `api` como **alias A/AAAA** para o ALB; validação do certificado do ACM por DNS.
4. Troque os nameservers no registrador para os quatro da hosted zone. Se DNSSEC estiver ligado na Cloudflare,
   **desligue no registrador antes** e reative pelo Route 53 depois, senão o domínio para de resolver.
5. Só remova a zona da Cloudflare depois de `dig NS <dominio>` mostrar o Route 53 e a fumaça
   passar.

## Alertas e custo: `alert_emails`

`alert_emails` vazio (o padrão) **desliga** o orçamento mensal e o alerta de anomalia de custo (nem são criados) e deixa os alarmes do CloudWatch sem destinatário. O `terraform plan` mostra um aviso (bloco `check`), sem bloquear. Preencha no `terraform.tfvars` (não vai para o repositório) e confirme o e-mail de inscrição do SNS. `monthly_budget_usd` agora é 110 (era 80): a ESTIMATIVA da stack é US$ 90-100/mês, sem medição; ajuste pela fatura real.

## Custo

Estimativa por preço público (não é fatura), ~US$90-100/mês: ALB ~20, Fargate 0,5 vCPU/1 GB ~18, RDS+disco ~14,
ElastiCache ~12, WAF ~9, IPv4 público ~15, resto ~5. Orçamento e anomalia: `cost.tf` e `github.tf` (já existem).

| Item | Economia estimada | Risco | Estado |
|---|---|---|---|
| Reter só os 5 últimos snapshots `pre-deploy-*` (`PRE_DEPLOY_SNAPSHOTS_KEEP`, variável do repo) | ~US$0,1/GB-mês por snapshot velho (cresce sem teto antes) | baixo: só manuais `pre-deploy-*`; IAM `rds:DeleteDBSnapshot` restrito a esse prefixo | feito |
| Logs do CloudWatch 30 -> 14 dias | ~US$0,5-1/mês | baixo: nenhum doc exige 30; auditoria fica no banco; `LOG_LEVEL=info` | feito |
| ECR: sem tag em 7 dias, 10 imagens (era 30) | centavos | baixo: 10 versões bastam para rollback | feito |
| EFS para Infrequent Access em 30 dias | centavos | nenhum | já existia |
| Tamanhos (db.t4g.micro, cache.t4g.micro, disco 20 GB gp3, Fargate 0,5/1) | 0 | já no mínimo; a tarefa única roda API + BullMQ + Baileys | não mexer |
| Fargate ARM64 (Graviton) | ~US$3-4/mês (~20% do Fargate) | médio: imagem `linux/arm64` no deploy.yml e Dockerfile, deps nativas (Baileys, sharp, prisma engines) a testar | não feito |
| Remover WAF | ~US$9 | alto: o ALB não é restrito à Cloudflare | recusado |
| Fargate Spot | ~US$5 | alto: reclaim derruba sessões do WhatsApp e workers no mesmo processo | recusado |
| ALB em 1 AZ | ~US$3,6 (um IPv4) | alto: o ALB exige 2 AZs; perde disponibilidade | recusado |
| Multi-AZ do RDS/NAT | n/a | RDS já é single-AZ (a decisão fica em `data.tf`); não há NAT | nada a cortar |
| Trocar o Redis | até ~US$12 | alto: BullMQ exige Redis; ElastiCache já é o menor nó | recusado |

## Painel e ordem do apply depois do merge

- **Painel** `sil-producao` (CloudWatch, `dashboard.tf`): ALB (requisições, 5xx, p95, alvos saudáveis), WAF bloqueios, ECS CPU/memória, RDS CPU/conexões/espaço, Redis memória/conexões. Alarme novo `sil-alb-latencia-p95` (p95 > 2 s por 15 min). Custo: centavos. Desfazer: apague `dashboard.tf` e aplique.
- **Performance Insights do RDS não foi ligado**: a classe padrão `db.t4g.micro` não o suporta (a AWS recusa e o apply falharia). Ligue só ao subir `db_instance_class`.
- **Ordem (a dona executa; nada é automático):** 1) merge na `main` e o workflow Deploy publica a imagem com `/status/live`; 2) preencha `alert_emails` no `terraform.tfvars`; 3) `terraform plan` e confira (EFS access point do canvas, nova task definition, WAF, painel, alarme, `STRIPE_ENABLED_CURRENCIES=brl`); 4) `terraform apply`; 5) confirme o e-mail do SNS e abra o painel.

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
| Bots | `ZAPI_*` (horário, intervalos e tetos anti-banimento do WhatsApp por Baileys) | Opcionais | Têm padrão (`docs/ZAPI_WHATSAPP_GRUPOS.md`) |
| E-mail | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM*` | Opcionais no schema | Sem SMTP não saem e-mails de verificação nem recuperação de senha |
| Deploy | Variáveis do GitHub Actions (`DEPLOY_ENABLED` e as da AWS) | Fora do backend | Ver "O que o workflow faz" acima; o deploy automático fica desligado sem `DEPLOY_ENABLED` |

As demais variáveis (`MONITOR_*`, `SCAN_*`, `COMPOSER_*`, `ANALYTICS_*`, `BILLING_*`, `PRODUCT_*`, `HTTP_FETCH_TIMEOUT_MS`) são ajustes finos com padrão e não precisam ir ao cofre.
Lista completa e exemplos: `docs/ENVIRONMENT_VARIABLES.md`.

## Depois de um `terraform apply` que muda env ou secrets do backend

O serviço ECS ignora mudanças de `task_definition` no Terraform, e o job `backend` do deploy copia a revisão que o serviço já usa.
Por isso uma variável nova (`FRONTEND_URL`, `FRONTEND_PROXY_SECRET`) só chega às tarefas com um `update-service` manual, uma vez:

```bash
aws ecs update-service --cluster sil --service sil-backend --task-definition sil-backend --force-new-deployment
```

(`--task-definition sil-backend` sem número usa a última revisão ACTIVE, a que o Terraform acabou de registrar.)
A chave `FRONTEND_PROXY_SECRET` precisa existir no JSON do segredo `sil/prod/app` antes, senão a tarefa não sobe.
