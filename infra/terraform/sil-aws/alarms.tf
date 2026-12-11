# Alertas operacionais do backend, por e-mail (SNS). Sem e-mail em var.alert_emails, os alarmes existem mas ninguém é avisado.
# Sem kms_master_key_id: a chave gerenciada `alias/aws/sns` não deixa o CloudWatch publicar, e os alarmes ficariam mudos.
# O tópico só carrega nomes de alarme e métricas (nada sensível); a política abaixo limita quem publica.
resource "aws_sns_topic" "alerts" {
  name = "sil-alerts"
}

resource "aws_sns_topic_policy" "alerts" {
  arn = aws_sns_topic.alerts.arn
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "CloudWatchAlarmsPublish"
      Effect    = "Allow"
      Principal = { Service = "cloudwatch.amazonaws.com" }
      Action    = "sns:Publish"
      Resource  = aws_sns_topic.alerts.arn
      Condition = { StringEquals = { "aws:SourceAccount" = data.aws_caller_identity.me.account_id } }
      },
    ]
  })
}

resource "aws_sns_topic_subscription" "email" {
  for_each  = toset(var.alert_emails)
  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "email"
  endpoint  = each.value
}

locals {
  alarm_actions = [aws_sns_topic.alerts.arn]
  alarms = {
    alb-5xx = {
      desc      = "Backend respondendo 5xx (10+ em 5 min)"
      ns        = "AWS/ApplicationELB", metric = "HTTPCode_Target_5XX_Count", stat = "Sum", op = "GreaterThanOrEqualToThreshold"
      threshold = 10, periods = 1, missing = "notBreaching"
      dims      = { LoadBalancer = aws_lb.sil.arn_suffix, TargetGroup = aws_lb_target_group.backend.arn_suffix }
    }
    alb-unhealthy = {
      desc      = "Alvo do backend reprovado no health check"
      ns        = "AWS/ApplicationELB", metric = "UnHealthyHostCount", stat = "Maximum", op = "GreaterThanOrEqualToThreshold"
      threshold = 1, periods = 2, missing = "notBreaching"
      dims      = { LoadBalancer = aws_lb.sil.arn_suffix, TargetGroup = aws_lb_target_group.backend.arn_suffix }
    }
    ecs-cpu = {
      desc      = "CPU do backend acima de 80% por 15 min"
      ns        = "AWS/ECS", metric = "CPUUtilization", stat = "Average", op = "GreaterThanThreshold"
      threshold = 80, periods = 3, missing = "notBreaching"
      dims      = { ClusterName = aws_ecs_cluster.sil.name, ServiceName = aws_ecs_service.backend.name }
    }
    ecs-memory = {
      desc      = "Memória do backend acima de 80% por 15 min"
      ns        = "AWS/ECS", metric = "MemoryUtilization", stat = "Average", op = "GreaterThanThreshold"
      threshold = 80, periods = 3, missing = "notBreaching"
      dims      = { ClusterName = aws_ecs_cluster.sil.name, ServiceName = aws_ecs_service.backend.name }
    }
    rds-cpu = {
      desc      = "CPU do RDS acima de 80% por 15 min"
      ns        = "AWS/RDS", metric = "CPUUtilization", stat = "Average", op = "GreaterThanThreshold"
      threshold = 80, periods = 3, missing = "notBreaching"
      dims      = { DBInstanceIdentifier = aws_db_instance.sil.identifier }
    }
    rds-storage = {
      desc      = "Menos de 2 GiB livres no RDS"
      ns        = "AWS/RDS", metric = "FreeStorageSpace", stat = "Minimum", op = "LessThanThreshold"
      threshold = 2147483648, periods = 1, missing = "notBreaching"
      dims      = { DBInstanceIdentifier = aws_db_instance.sil.identifier }
    }
    rds-connections = {
      desc      = "Conexões do RDS perto do limite (db.t4g.micro aceita ~110)"
      ns        = "AWS/RDS", metric = "DatabaseConnections", stat = "Maximum", op = "GreaterThanThreshold"
      threshold = 80, periods = 2, missing = "notBreaching"
      dims      = { DBInstanceIdentifier = aws_db_instance.sil.identifier }
    }
    redis-memory = {
      desc      = "Redis acima de 80% de memória (noeviction: acima disso as filas passam a falhar)"
      ns        = "AWS/ElastiCache", metric = "DatabaseMemoryUsagePercentage", stat = "Maximum", op = "GreaterThanThreshold"
      threshold = 80, periods = 2, missing = "notBreaching"
      dims      = { CacheClusterId = tolist(aws_elasticache_replication_group.sil.member_clusters)[0] }
    }
  }
}

resource "aws_cloudwatch_metric_alarm" "this" {
  for_each            = local.alarms
  alarm_name          = "sil-${each.key}"
  alarm_description   = each.value.desc
  namespace           = each.value.ns
  metric_name         = each.value.metric
  statistic           = each.value.stat
  comparison_operator = each.value.op
  threshold           = each.value.threshold
  evaluation_periods  = each.value.periods
  period              = 300
  treat_missing_data  = each.value.missing
  dimensions          = each.value.dims
  alarm_actions       = local.alarm_actions
  ok_actions          = local.alarm_actions
}

# Backend fora do ar: sem alvo saudável (métrica ausente = nenhuma tarefa registrada, então conta como falha).
resource "aws_cloudwatch_metric_alarm" "down" {
  count               = var.services_enabled ? 1 : 0
  alarm_name          = "sil-backend-fora-do-ar"
  alarm_description   = "Nenhum alvo saudável no target group do backend"
  namespace           = "AWS/ApplicationELB"
  metric_name         = "HealthyHostCount"
  statistic           = "Minimum"
  comparison_operator = "LessThanThreshold"
  threshold           = 1
  evaluation_periods  = 2
  period              = 60
  treat_missing_data  = "breaching"
  dimensions          = { LoadBalancer = aws_lb.sil.arn_suffix, TargetGroup = aws_lb_target_group.backend.arn_suffix }
  alarm_actions       = local.alarm_actions
  ok_actions          = local.alarm_actions
}
