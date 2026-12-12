# SIL na AWS (versão enxuta, us-east-2)

Stack separada de `../` (S3 + orçamento). Cria: ALB próprio, ECS Fargate (backend e frontend), ECR, RDS Postgres 15,
Redis, EFS (avatares), Secrets Manager, certificado ACM, DNS no Route 53 e a role OIDC do deploy.
Desenho e regras gerais: `docs/DEPLOY_AWS.md`. Diferenças desta versão: sem NAT (tarefas em subnets públicas, mas só o
ALB alcança as portas delas), RDS e Redis em instância única, sem WAF.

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

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:ada7e9dc9c4979e6ae7c57037df76c010aefce5273d04d0c76f9a7149766a24a -->

1. GitHub: environment `production` (required reviewers, só `main`) e as variáveis de `github_vars` (nenhuma é segredo).
2. Provisione o login `sil_app` seguindo a seção abaixo. Preencha `sil/prod/app` com `scripts/wizard-aws-migracao.sh`.
   Responda **`n`** a “Gravar as 10 variáveis agora?”: o wizard gera URLs diferentes e sobrescreveria o
   `FRONTEND_URL` do passo 1. Use o `DATABASE_URL` de `sil_app` e preserve as outras chaves já gravadas se o
   ambiente existir. O Route 53 já é gerido pelo Terraform; pare o wizard após gravar o segredo.
3. Em Actions → **Deploy (AWS)** → **Run workflow** na `main`, marque **bootstrap**. O workflow confere que os dois
   serviços têm zero tarefas desejadas, publica as imagens, roda a migração e atualiza as revisões dos serviços sem
   rodar a fumaça.
4. Grave `services_enabled = true` em `production.auto.tfvars` (mantenha o arquivo para os próximos applies) e rode
   `terraform apply` com as mesmas variáveis dos outros passos. Espere os dois serviços estabilizarem e rode, a partir
   da raiz do repositório, `bash scripts/smoke-frontend.sh <FRONTEND_URL>` com a URL do passo 1. Só depois de a fumaça
   passar configure `DEPLOY_ENABLED=true`.

## Credencial PostgreSQL da aplicação

Em um cliente PostgreSQL com acesso autorizado ao RDS pela VPC, conecte ao banco `sil` como `sil_admin` com o
segredo `db_admin_secret_arn`. Mantenha o RDS privado. Para um banco novo, execute no `psql`:

```sql
CREATE ROLE sil_app LOGIN;
\password sil_app
GRANT CONNECT ON DATABASE sil TO sil_app;
GRANT USAGE, CREATE ON SCHEMA public TO sil_app;
```

Use uma senha própria para `sil_app` e informe ao wizard a URL
`postgresql://sil_app:<senha-codificada>@<db_endpoint>:5432/sil?sslmode=require`. Em banco existente, antes de
trocar a URL, transfira para `sil_app` a propriedade dos objetos do SIL (incluindo `_prisma_migrations`) que as
migrações precisam alterar e confira a conexão e as permissões com o novo login. Atualize apenas `DATABASE_URL`
no segredo existente, preservando as outras chaves.

O ECS injeta essa URL tanto no backend quanto na tarefa de migração. A rotação de `sil_admin` pelo RDS não afeta as
conexões do SIL. Se trocar a senha de `sil_app`, coordene a troca em uma janela de manutenção: atualize a senha no
PostgreSQL e a URL no Secrets Manager e faça um novo deploy. Tarefas já iniciadas não recebem o novo valor.

## Aplicar mudanças nas tarefas

Para alterar configuração das tarefas, rode `terraform apply`, cadastre também as variáveis
`ECS_BACKEND_TASK_TEMPLATE` e `ECS_FRONTEND_TASK_TEMPLATE` de `github_vars` se ainda não estiverem no GitHub e rode
**Deploy (AWS)** sem marcar **bootstrap** quando os serviços estiverem ativos. O workflow copia os modelos mais recentes
do Terraform e publica novas revisões com as imagens do deploy. A tag do frontend também depende de
`NEXT_PUBLIC_API_URL`, pois a URL é embutida no build. Até o deploy, os serviços continuam com a revisão publicada.
Coordene os applies com o deploy para que os modelos não mudem durante a execução.

Para adicionar um segredo, inclua a chave em `app_secret_keys`, grave-a em `sil/prod/app` e siga o mesmo fluxo.

<!-- /coderabbit-ai-generated:v1 -->
O state local guarda o token do Redis: não commite nem compartilhe. O ALB e o RDS têm proteção contra exclusão.
