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

## Task definition: o Terraform não é a fonte da verdade do backend em produção

O serviço `sil-backend` tem `ignore_changes = [task_definition]`. A task definition que o Terraform declara usa a imagem
`sil-backend:bootstrap` e serve só para criar o serviço. Quem troca a revisão em produção é o workflow `deploy.yml`, que
**clona a revisão atual do serviço** e troca só a imagem.

Consequências:

- **Segredo novo** (uma chave nova em `app_secret_keys`): o Terraform cria uma task definition nova, mas o serviço continua
  na revisão antiga e não recebe a chave. Registre uma revisão a partir da atual com o mapeamento novo
  (`<arn do segredo>:CHAVE::`) e atualize o serviço, ou o próximo deploy sobe um container sem a variável. Se a variável é
  obrigatória (o backend recusa subir sem ela), o health check falha e o circuit breaker reverte. Se é opcional
  (ex.: `CREDENTIAL_ENCRYPTION_KEY_PREVIOUS`), a task passa no health check sem ela e **não reverte**: só deixa de
  decifrar as credenciais antigas. Antes de rotacionar uma chave, confirme que a revisão em execução tem o mapeamento.
  Foi o que aconteceu com `LOG_PII_HMAC_KEY` (revisões 14 e 15, 2026-12-12).
- **`terraform apply` completo**: registra uma task definition nova com a imagem `bootstrap`. Isso não troca o serviço
  (`ignore_changes`), mas deixa uma revisão inútil. Não aponte o serviço para ela.
- **Antes de aplicar**, confira com `terraform plan -state=<estado real>` e use `-target` para mudanças de IAM, WAF e
  similares. No WAF, aplicar só a ACL (`aws_wafv2_web_acl.sil`) pode não anexá-la ao ALB: o plano precisa incluir
  `aws_wafv2_web_acl_association.alb`, e depois do apply verifique o anexo
  (`aws wafv2 get-web-acl-for-resource --resource-arn <arn do ALB>` deve devolver a ACL).

