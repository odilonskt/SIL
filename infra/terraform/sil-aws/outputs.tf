# Valores para as variáveis do repositório no GitHub (Settings > Variables). Nenhum é segredo.
output "github_vars" {
  value = {
    AWS_REGION           = var.aws_region
    AWS_DEPLOY_ROLE_ARN  = aws_iam_role.deploy.arn
    ECS_CLUSTER          = aws_ecs_cluster.sil.name
    ECS_BACKEND_SERVICE  = aws_ecs_service.backend.name
    ECS_FRONTEND_SERVICE = aws_ecs_service.frontend.name
    ECS_SUBNETS          = join(",", data.aws_subnets.default.ids)
    ECS_SECURITY_GROUP   = aws_security_group.tasks.id
    ECS_ASSIGN_PUBLIC_IP = "ENABLED"
    RDS_INSTANCE_ID      = aws_db_instance.sil.identifier
    NEXT_PUBLIC_API_URL  = "https://${var.api_domain}"
    FRONTEND_URL         = "https://${var.app_domain}"
  }
}

output "db_admin_secret_arn" {
  description = "Senha do admin do Postgres (gerida pela RDS). Use para montar o DATABASE_URL (com ?sslmode=require)."
  value       = aws_db_instance.sil.master_user_secret[0].secret_arn
}

output "db_endpoint" {
  value = aws_db_instance.sil.address
}

output "app_secret_name" {
  value = aws_secretsmanager_secret.app.name
}
