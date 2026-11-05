# Terraform — bucket de imagens + alarme de custo

Infraestrutura mínima pra guardar imagens (produtos, uploads de usuário) num bucket S3 privado, mais um alarme de
orçamento mensal na conta AWS. **Nada disso foi aplicado ainda** — é só código, preparado antes de existir uma conta
AWS. Não roda em CI; é aplicado manualmente por uma pessoa.

## O que isto cria

- `aws_s3_bucket.images` — bucket privado (bloqueio total de acesso público), com versionamento, criptografia
  SSE-S3, CORS pra upload direto do navegador e uma lifecycle rule que expira uploads não confirmados em
  `tmp/*` depois de `image_object_expiration_days` dias.
- `data.aws_iam_policy_document.images_backend_access` — só o JSON da política mínima (`PutObject`/`GetObject`/
  `DeleteObject`/`ListBucket`) que o backend precisa. **Não cria usuário IAM nem access key**: uma secret key
  criada pelo Terraform fica em texto claro no state. Crie a identidade (usuário IAM ou role) manualmente, anexe
  essa política e gere a chave fora do Terraform (ou use Secrets Manager/SSM se preferir automatizar depois).
- `aws_budgets_budget.monthly_cost` — alerta por e-mail em 80% e 100% do teto mensal configurado, e uma previsão de
  estouro. É o "avisa quando o custo passar de X" pedido — nada além disso, de propósito.

Imagens são servidas por **URL pré-assinada** (presigned GET, curta duração), nunca por ACL pública de objeto ou
bucket público — ver comentário em `s3.tf`.

## Pré-requisitos (quando a conta AWS existir)

1. Conta AWS criada, com billing habilitado (AWS Budgets precisa disso).
2. Terraform >= 1.5 instalado.
3. Credenciais configuradas de um dos jeitos padrão do provider AWS — nunca hardcoded em `.tf`:
   - `aws configure` (grava em `~/.aws/credentials`), ou
   - variáveis de ambiente `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` (e `AWS_SESSION_TOKEN` se for credencial
     temporária).
4. Um usuário/role IAM com permissão pra criar bucket S3 e orçamento (`budgets:*`, `s3:*` no escopo do bucket, ou
   `AdministratorAccess` só pra esse apply inicial, se for conta nova de uso pessoal).

## Como aplicar (manual, não em CI)

```bash
cd infra/terraform
terraform init
terraform plan -var='budget_alert_emails=["seu-email@dominio.com"]'
terraform apply -var='budget_alert_emails=["seu-email@dominio.com"]'
```

Ou crie um `terraform.tfvars` (não commitado — já deve entrar no `.gitignore` da raiz do repo, confira antes):

```hcl
budget_alert_emails = ["seu-email@dominio.com"]
frontend_origins    = ["https://seu-dominio.com"]
monthly_budget_usd  = 20
```

Depois do `apply`, pegue os outputs e configure no backend (`packages/backend/.env`, nunca commitado):

```bash
terraform output images_bucket_name
terraform output -raw images_backend_iam_policy_json   # anexe na identidade IAM do backend
```

```env
AWS_REGION=sa-east-1
AWS_S3_BUCKET_IMAGES=<images_bucket_name>
AWS_ACCESS_KEY_ID=<chave do usuário/role IAM criado manualmente>
AWS_SECRET_ACCESS_KEY=<secret correspondente>
```

## Não fazer (por enquanto)

- Não rodar `terraform apply` sem revisar `terraform plan` antes.
- Não automatizar isso em CI/CD até existir um backend remoto de state (S3 + lock) e revisão de segurança — ver
  comentário em `provider.tf`.
- Não dar ACL pública a nenhum objeto do bucket; isso contradiz a decisão de servir por URL assinada.
- Não gerar `aws_iam_access_key` via Terraform (secret ficaria no state em texto claro).
