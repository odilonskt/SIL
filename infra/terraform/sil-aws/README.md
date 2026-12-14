# SIL na AWS (versão enxuta, us-east-2)

Stack separada de `../` (S3 + orçamento). Cria: ALB próprio, ECS Fargate (só o backend; o front está na Cloudflare, `docs/DEPLOY_CLOUDFLARE.md`), ECR, RDS Postgres 15,
Redis, EFS (avatares), Secrets Manager, certificado ACM, DNS no Route 53 e a role OIDC do deploy.
Desenho e regras gerais: `docs/DEPLOY_AWS.md`. Diferenças desta versão: sem NAT (tarefas em subnets públicas, mas só o
ALB alcança as portas delas), RDS e Redis em instância única. Inclui alarmes (`alarms.tf`), WAF no ALB (`waf.tf`, `enable_waf`) e alerta de anomalia de custo (`cost.tf`); os alertas por e-mail exigem `alert_emails`.

## Aplicar (uma pessoa, na sua máquina)

```bash
cd infra/terraform/sil-aws
eval "$(aws configure export-credentials --format env)"   # o Terraform não lê o `aws login`
terraform init
terraform plan -var='alert_emails=["voce@exemplo.com"]'
terraform apply -var='alert_emails=["voce@exemplo.com"]'
terraform output github_vars
```

## Depois do apply, nesta ordem

1. GitHub: environment `production` (required reviewers, só `main`) e as variáveis de `github_vars` (nenhuma é segredo).
2. Preencher o segredo `sil/prod/app` com `scripts/wizard-aws-migracao.sh` (chaves em `app_secret_keys`; o
   `DATABASE_URL` usa a senha do segredo `db_admin_secret_arn` e termina em `?sslmode=require`).
   Quando o wizard perguntar "Gravar as 10 variáveis agora?", responda `n`: as de `github_vars` já foram definidas no
   passo 1, e a gravação trocaria `FRONTEND_URL` por `https://app.$DOMINIO`, host que esta stack não serve.
   **Rotação da senha do RDS:** com `manage_master_user_password` a RDS troca a senha a cada 7 dias, e a cópia em
   `DATABASE_URL` fica velha (novas conexões falham). Depois de cada rotação, regrave `DATABASE_URL` com a senha vigente de
   `db_admin_secret_arn` e force novo deploy das tarefas (`aws ecs update-service ... --force-new-deployment`). Para
   eliminar essa rotina, troque para usuário próprio da aplicação (pendência).
3. Rodar o workflow Deploy (AWS) à mão: sobe a imagem, roda a migração e atualiza o serviço. Com `desired_count=0` o ALB
   responde 503 e o último passo ("Fumaça pós-deploy", `/api/v1/status`) falha: é esperado neste bootstrap, a imagem e a
   revisão já foram publicadas. A fumaça só vale depois do passo 4 (confira com `curl https://api.<dominio>/api/v1/status`).
4. Persista `services_enabled = true` em `terraform.tfvars` (`-var` vale só para uma execução; o default é `false` e o
   próximo apply derrubaria o backend) e rode `terraform apply`. Liga 1 tarefa do backend; só então `DEPLOY_ENABLED=true`.

Novo segredo no backend: acrescente a chave em `app_secret_keys`, grave no `sil/prod/app` e aplique e rode o `update-service` manual de `docs/DEPLOY_AWS.md` ("Depois de um `terraform apply`..."); o deploy só troca a imagem.
O state local guarda o token do Redis: não commite nem compartilhe. O ALB e o RDS têm proteção contra exclusão.

## Task definition: o Terraform não é a fonte da verdade do backend em produção

O serviço `sil-backend` tem `ignore_changes = [task_definition]`. A task definition que o Terraform declara usa a imagem
`sil-backend:bootstrap` e serve só para criar o serviço. Quem troca a revisão em produção é o workflow `deploy.yml`, que
**clona a revisão atual do serviço** e troca só a imagem.

Consequências:

- **Segredo novo** (uma chave nova em `app_secret_keys`): o Terraform cria uma task definition nova, mas o serviço continua
  na revisão antiga e não recebe a chave. Registre uma revisão a partir da atual com o mapeamento novo
  (`<arn do segredo>:CHAVE::`) e atualize o serviço, ou o próximo deploy sobe um container sem a variável e o ECS reverte.
  Foi o que aconteceu com `LOG_PII_HMAC_KEY` (revisões 14 e 15, 2026-12-12).
- **`terraform apply` completo**: registra uma task definition nova com a imagem `bootstrap`. Isso não troca o serviço
  (`ignore_changes`), mas deixa uma revisão inútil. Não aponte o serviço para ela.
- **Antes de aplicar**, confira com `terraform plan -state=<estado real>` e use `-target` para mudanças de IAM, WAF e
  similares.

