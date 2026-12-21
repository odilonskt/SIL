# Deploy sem chave fixa: o GitHub troca um token OIDC por esta role (só o environment production do repo).
resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

data "aws_iam_policy_document" "github_assume" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values = concat(
        [for r in concat([var.github_repo], var.github_repo_immutable) : "repo:${r}:environment:production"],
        [for r in concat([var.github_repo], var.github_repo_immutable) : "repo:${r}:environment:Production"],
      )
    }
  }
}

resource "aws_iam_role" "deploy" {
  name                 = "sil-github-deploy"
  assume_role_policy   = data.aws_iam_policy_document.github_assume.json
  max_session_duration = 3600
}

locals {
  acct = data.aws_caller_identity.me.account_id
}

resource "aws_iam_role_policy" "deploy" {
  role = aws_iam_role.deploy.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = "ecr:GetAuthorizationToken", Resource = "*" },
      {
        Effect = "Allow"
        Action = ["ecr:BatchCheckLayerAvailability", "ecr:InitiateLayerUpload", "ecr:UploadLayerPart",
        "ecr:CompleteLayerUpload", "ecr:PutImage", "ecr:BatchGetImage"]
        Resource = [for r in aws_ecr_repository.sil : r.arn]
      },
      # Estas duas ações da ECS não aceitam restrição de recurso.
      { Effect = "Allow", Action = ["ecs:RegisterTaskDefinition", "ecs:DescribeTaskDefinition"], Resource = "*" },
      {
        Effect   = "Allow"
        Action   = ["ecs:DescribeServices", "ecs:UpdateService"]
        Resource = [aws_ecs_service.backend.id]
      },
      {
        Effect    = "Allow"
        Action    = ["ecs:RunTask"]
        Resource  = "arn:aws:ecs:${var.aws_region}:${local.acct}:task-definition/sil-*:*"
        Condition = { ArnEquals = { "ecs:cluster" = aws_ecs_cluster.sil.arn } }
      },
      {
        Effect   = "Allow"
        Action   = ["ecs:DescribeTasks"]
        Resource = "arn:aws:ecs:${var.aws_region}:${local.acct}:task/sil/*"
      },
      {
        Effect    = "Allow"
        Action    = "iam:PassRole"
        Resource  = [aws_iam_role.execution.arn, aws_iam_role.backend_task.arn]
        Condition = { StringEquals = { "iam:PassedToService" = "ecs-tasks.amazonaws.com" } }
      },
      {
        Effect   = "Allow"
        Action   = ["rds:CreateDBSnapshot", "rds:AddTagsToResource"] # o snapshot copia as tags da instância
        Resource = [aws_db_instance.sil.arn, "arn:aws:rds:${var.aws_region}:${local.acct}:snapshot:pre-deploy-*"]
      },
      {
        Effect   = "Allow" # retenção dos pre-deploy-* no deploy.yml; nunca apaga automáticos nem outros nomes
        Action   = "rds:DeleteDBSnapshot"
        Resource = "arn:aws:rds:${var.aws_region}:${local.acct}:snapshot:pre-deploy-*"
      },
      { Effect = "Allow", Action = "rds:DescribeDBSnapshots", Resource = "*" },
    ]
  })
}

resource "aws_budgets_budget" "monthly" {
  count        = length(var.alert_emails) > 0 ? 1 : 0
  name         = "sil-monthly-cost"
  budget_type  = "COST"
  limit_amount = tostring(var.monthly_budget_usd)
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  dynamic "notification" {
    for_each = [["ACTUAL", 80], ["ACTUAL", 100], ["FORECASTED", 100]]
    content {
      comparison_operator        = "GREATER_THAN"
      threshold                  = notification.value[1]
      threshold_type             = "PERCENTAGE"
      notification_type          = notification.value[0]
      subscriber_email_addresses = var.alert_emails
    }
  }
}
