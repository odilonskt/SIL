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
3. Rodar o workflow Deploy (AWS) à mão: sobe as imagens e roda a migração.
4. `terraform apply -var='services_enabled=true'` liga 1 tarefa do backend; só então `DEPLOY_ENABLED=true`.

Novo segredo no backend: acrescente a chave em `app_secret_keys`, grave no `sil/prod/app` e aplique (o deploy só troca a imagem).
O state local guarda o token do Redis: não commite nem compartilhe. O ALB e o RDS têm proteção contra exclusão.
