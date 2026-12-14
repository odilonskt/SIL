# SIL na AWS (versão enxuta, us-east-2)

Stack separada de `../` (S3 + orçamento). Cria: ALB próprio, ECS Fargate (só o backend; o front está na Cloudflare, `docs/DEPLOY_CLOUDFLARE.md`), ECR, RDS Postgres 15,
Redis, EFS (avatares), Secrets Manager, certificado ACM, DNS no Route 53 e a role OIDC do deploy.
Desenho e regras gerais: `docs/DEPLOY_AWS.md`. Diferenças desta versão: sem NAT (tarefas em subnets públicas, mas só o
ALB alcança as portas delas), RDS e Redis em instância única. Inclui alarmes (`alarms.tf`), WAF no ALB (`waf.tf`, `enable_waf`) e alerta de anomalia de custo (`cost.tf`); os alertas por e-mail exigem `alert_emails`.

## Aplicar (uma pessoa, na sua máquina)

```bash
cd infra/terraform/sil-aws
eval "$(aws configure export-credentials --format env)"   # o Terraform não lê o `aws login`
# Entradas fixas num arquivo (ignorado pelo git): cada plan reavalia as variáveis, e um `-var` esquecido volta ao
# default (alert_emails = [] apagaria o orçamento e os alertas).
echo 'alert_emails = ["voce@exemplo.com"]' > terraform.tfvars
terraform init
terraform plan
terraform apply
terraform output github_vars
```

## Depois do apply, nesta ordem

1. GitHub: environment `production` (required reviewers, só `main`) e as variáveis de `github_vars` (nenhuma é segredo).
2. Preencher o segredo `sil/prod/app` com `scripts/wizard-aws-migracao.sh` (chaves em `app_secret_keys`; a tarefa só sobe
   com TODAS no JSON, e o wizard avisa as que ficaram de fora). O `DATABASE_URL` **não** usa a senha do segredo
   `db_admin_secret_arn`: a RDS a rotaciona sozinha (7 dias) e a cópia no `sil/prod/app` ficaria inválida. Crie no banco
   um role próprio da aplicação (dono do schema `public`, com senha própria que só você rotaciona) e use esse usuário;
   o `sil_admin` fica para esse passo único. A URL termina em `?sslmode=require`. Trocar a senha do role exige
   atualizar o `sil/prod/app` e forçar um novo deployment do serviço (o ECS lê o segredo só ao iniciar a tarefa).
3. Rodar o workflow Deploy (AWS) à mão: sobe as imagens e roda a migração. Com o serviço em 0 tarefas a fumaça é
   ignorada (não há alvo no ALB); o resultado do deploy ainda não prova nada sobre o app no ar. Falha no passo "Migração" (por exemplo, chave de `app_secret_keys` ausente no JSON) não é esse caso esperado: o `update-service` não roda e o serviço fica na imagem `bootstrap`. Só siga para o passo 4 com o job Backend concluído (`update-service` e `services-stable`).
4. Acrescentar `services_enabled = true` ao `terraform.tfvars` e `terraform apply`: liga 1 tarefa do backend. Reexecute
   o workflow Deploy (agora com a fumaça valendo); só então `DEPLOY_ENABLED=true`.

Novo segredo no backend: acrescente a chave em `app_secret_keys`, grave no `sil/prod/app`, aplique e rode o deploy: ele parte da
revisão mais nova da família `sil-backend` (a do Terraform) e troca só a imagem, então a chave nova chega ao serviço.
O state local guarda o token do Redis: não commite nem compartilhe. O ALB e o RDS têm proteção contra exclusão.

## Task definition: o Terraform não é a fonte da verdade do backend em produção

O serviço `sil-backend` tem `ignore_changes = [task_definition]`. A task definition que o Terraform declara usa a imagem
`sil-backend:bootstrap` e serve só para criar o serviço e carregar o mapeamento de segredos. Quem troca a revisão do
serviço é o workflow `deploy.yml`, que parte da **revisão mais nova da família `sil-backend`** (a registrada pelo Terraform
ou pelo último deploy) e troca só a imagem.

Consequências:

- **Segredo novo** (uma chave nova em `app_secret_keys`): `terraform apply` registra a revisão com o mapeamento; o próximo
  deploy parte dela e o serviço recebe a chave. Sem deploy, o serviço segue na revisão antiga. Se a variável é
  obrigatória (o backend recusa subir sem ela), o health check falha e o circuit breaker reverte. Se é opcional
  (ex.: `CREDENTIAL_ENCRYPTION_KEY_PREVIOUS`), a task passa no health check sem ela e **não reverte**: só deixa de
  decifrar as credenciais antigas. Antes de rotacionar uma chave, confirme que a revisão em execução tem o mapeamento.
- **`terraform apply` completo**: registra uma revisão com a imagem `bootstrap`. O serviço não muda na hora
  (`ignore_changes`) e o deploy seguinte troca a imagem. Não aponte o serviço para essa revisão à mão.
- **Revisão registrada à mão** (CLI/console) some do próximo deploy se um `apply` registrar outra depois: leve a mudança para o Terraform.
- **Antes de aplicar**, confira com `terraform plan -state=<estado real>` e use `-target` para mudanças de IAM, WAF e
  similares. No WAF, aplicar só a ACL (`aws_wafv2_web_acl.sil`) pode não anexá-la ao ALB: o plano precisa incluir
  `aws_wafv2_web_acl_association.alb`, e depois do apply verifique o anexo
  (`aws wafv2 get-web-acl-for-resource --resource-arn <arn do ALB>` deve devolver a ACL).
