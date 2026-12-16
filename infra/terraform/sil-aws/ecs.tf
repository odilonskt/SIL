locals {
  registry = "${data.aws_caller_identity.me.account_id}.dkr.ecr.${var.aws_region}.amazonaws.com"
}

resource "aws_cloudwatch_log_group" "svc" {
  for_each          = toset(["backend"])
  name              = "/sil/${each.value}"
  retention_in_days = 14 # estimativa: ~US$0,5-1/mês a menos (US$0,03/GB-mês); nenhum doc exige 30 (auditoria fica no banco)
}

resource "aws_ecs_cluster" "sil" {
  name = "sil"
}

# ---- IAM das tarefas ----
data "aws_iam_policy_document" "ecs_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ecs-tasks.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "execution" {
  name               = "sil-ecs-execution"
  assume_role_policy = data.aws_iam_policy_document.ecs_assume.json
}

resource "aws_iam_role_policy_attachment" "execution" {
  role       = aws_iam_role.execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_iam_role_policy" "execution_secrets" {
  role = aws_iam_role.execution.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "secretsmanager:GetSecretValue"
      Resource = [aws_secretsmanager_secret.app.arn, aws_secretsmanager_secret.redis_url.arn]
    }]
  })
}

# Task role do backend: só o EFS dos avatares e das artes do canvas. Sem permissão AWS = SSRF não vira credencial.
resource "aws_iam_role" "backend_task" {
  name               = "sil-backend-task"
  assume_role_policy = data.aws_iam_policy_document.ecs_assume.json
}

resource "aws_iam_role_policy" "backend_efs" {
  role = aws_iam_role.backend_task.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = ["elasticfilesystem:ClientMount", "elasticfilesystem:ClientWrite"]
      Resource  = aws_efs_file_system.uploads.arn
      Condition = { StringEquals = { "elasticfilesystem:AccessPointArn" = [aws_efs_access_point.uploads.arn, aws_efs_access_point.canvas.arn] } }
    }]
  })
}

# ---- Task definitions iniciais (o deploy só troca a imagem; "bootstrap" nunca é puxada com 0 tarefas) ----
resource "aws_ecs_task_definition" "backend" {
  family                   = "sil-backend"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 512
  memory                   = 1024
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.backend_task.arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "X86_64"
  }

  volume {
    name = "uploads"
    efs_volume_configuration {
      file_system_id     = aws_efs_file_system.uploads.id
      transit_encryption = "ENABLED"
      authorization_config {
        access_point_id = aws_efs_access_point.uploads.id
        iam             = "ENABLED"
      }
    }
  }

  volume {
    name = "canvas"
    efs_volume_configuration {
      file_system_id     = aws_efs_file_system.uploads.id
      transit_encryption = "ENABLED"
      authorization_config {
        access_point_id = aws_efs_access_point.canvas.id
        iam             = "ENABLED"
      }
    }
  }

  container_definitions = jsonencode([{
    name         = "backend"
    image        = "${local.registry}/sil-backend:bootstrap"
    essential    = true
    portMappings = [{ containerPort = 3001 }]
    mountPoints = [
      { sourceVolume = "uploads", containerPath = "/app/packages/backend/uploads" },
      { sourceVolume = "canvas", containerPath = "/app/packages/backend/storage/canvas-uploads" },
    ]
    environment = [
      { name = "NODE_ENV", value = "production" },
      { name = "TRUST_PROXY_HOPS", value = "1" },
      { name = "API_BASE_URL", value = "https://${var.api_domain}" },
      { name = "FRONTEND_URL", value = var.frontend_url },
      # Chat do painel ligado. O teto diário (centavos de real, custo estimado de todos os usuários) segura o gasto
      # dentro do orçamento de IA de R$ 50/mês; subir o valor é decisão do dono.
      # Fase 1 de pagamentos: só BRL (decisão do dono; docs/PAYMENTS.md). Fases 2 e 3 acrescentam usd e eur.
      { name = "STRIPE_ENABLED_CURRENCIES", value = "brl" },
      { name = "CHATBOT_ENABLED", value = "true" },
      { name = "CHAT_GLOBAL_DAILY_COST_CENTS", value = "150" },
      # O navegador passa pelo Worker (mesma origem do cookie); o Worker repassa /api/v1 para a API.
      { name = "GOOGLE_CALLBACK_URL", value = "${var.frontend_url}/api/v1/auth/google/callback" },
    ]
    secrets = concat(
      [for k in var.app_secret_keys : { name = k, valueFrom = "${aws_secretsmanager_secret.app.arn}:${k}::" }],
      [{ name = "REDIS_URL", valueFrom = aws_secretsmanager_secret.redis_url.arn }],
    )
    logConfiguration = {
      logDriver = "awslogs"
      options = {
        awslogs-group         = aws_cloudwatch_log_group.svc["backend"].name
        awslogs-region        = var.aws_region
        awslogs-stream-prefix = "backend"
      }
    }
  }])
}

resource "aws_ecs_service" "backend" {
  name                               = "sil-backend"
  cluster                            = aws_ecs_cluster.sil.id
  task_definition                    = aws_ecs_task_definition.backend.arn
  desired_count                      = var.services_enabled ? 1 : 0
  launch_type                        = "FARGATE"
  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200
  health_check_grace_period_seconds  = 120

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  network_configuration {
    subnets          = data.aws_subnets.default.ids
    security_groups  = [aws_security_group.tasks.id]
    assign_public_ip = true # sem NAT, é por aqui que a tarefa chega ao ECR e à internet
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.backend.arn
    container_name   = "backend"
    container_port   = 3001
  }

  depends_on = [aws_lb_listener_rule.api]

  # O workflow de deploy registra revisões novas e atualiza o serviço.
  lifecycle {
    ignore_changes = [task_definition]
  }
}
