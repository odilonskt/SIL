# Painel único do CloudWatch (ALB, WAF, ECS, RDS, Redis) e alarme de latência p95. Só leitura: não muda nada em produção.
# Desfazer: apague este arquivo e rode o apply (o painel e o alarme somem; nada mais depende deles).
locals {
  dash_tg    = { LoadBalancer = aws_lb.sil.arn_suffix, TargetGroup = aws_lb_target_group.backend.arn_suffix }
  dash_ecs   = { ClusterName = aws_ecs_cluster.sil.name, ServiceName = aws_ecs_service.backend.name }
  dash_rds   = { DBInstanceIdentifier = aws_db_instance.sil.identifier }
  dash_redis = { CacheClusterId = tolist(aws_elasticache_replication_group.sil.member_clusters)[0] }

  # Cada item: título, namespace, dimensões e séries [métrica, estatística].
  dash_widgets = concat([
    {
      title  = "ALB: requisições e 5xx"
      ns     = "AWS/ApplicationELB"
      dims   = local.dash_tg
      series = [["RequestCount", "Sum"], ["HTTPCode_Target_5XX_Count", "Sum"]]
    },
    {
      title  = "ALB: tempo de resposta p95 (s)"
      ns     = "AWS/ApplicationELB"
      dims   = local.dash_tg
      series = [["TargetResponseTime", "p95"]]
    },
    {
      title  = "ALB: alvos saudáveis"
      ns     = "AWS/ApplicationELB"
      dims   = local.dash_tg
      series = [["HealthyHostCount", "Minimum"], ["UnHealthyHostCount", "Maximum"]]
    },
    ], var.enable_waf ? [{
      title  = "WAF: requisições bloqueadas"
      ns     = "AWS/WAFV2"
      dims   = { WebACL = "sil", Region = var.aws_region, Rule = "ALL" }
      series = [["BlockedRequests", "Sum"]]
    }] : [], [
    {
      title  = "ECS: CPU e memória do backend (%)"
      ns     = "AWS/ECS"
      dims   = local.dash_ecs
      series = [["CPUUtilization", "Average"], ["MemoryUtilization", "Average"]]
    },
    {
      title  = "RDS: CPU (%) e conexões"
      ns     = "AWS/RDS"
      dims   = local.dash_rds
      series = [["CPUUtilization", "Average"], ["DatabaseConnections", "Maximum"]]
    },
    {
      title  = "RDS: espaço livre (bytes)"
      ns     = "AWS/RDS"
      dims   = local.dash_rds
      series = [["FreeStorageSpace", "Minimum"]]
    },
    {
      title  = "Redis: memória (%) e conexões"
      ns     = "AWS/ElastiCache"
      dims   = local.dash_redis
      series = [["DatabaseMemoryUsagePercentage", "Maximum"], ["CurrConnections", "Maximum"]]
    },
  ])
}

resource "aws_cloudwatch_dashboard" "sil" {
  dashboard_name = "sil-producao"
  dashboard_body = jsonencode({
    widgets = [for i, w in local.dash_widgets : {
      type   = "metric"
      x      = (i % 2) * 12
      y      = floor(i / 2) * 6
      width  = 12
      height = 6
      properties = {
        title  = w.title
        region = var.aws_region
        view   = "timeSeries"
        period = 300
        metrics = [for sr in w.series : concat(
          [w.ns, sr[0]],
          flatten([for k, v in w.dims : [k, v]]),
          [{ stat = sr[1] }],
        )]
      }
    }]
  })
}

# Latência p95 do alvo acima de 2 s por 15 min (3 períodos de 5 min). Sem tráfego a métrica some: não conta como falha.
resource "aws_cloudwatch_metric_alarm" "latency_p95" {
  alarm_name          = "sil-alb-latencia-p95"
  alarm_description   = "p95 do tempo de resposta do backend acima de 2 s por 15 min"
  namespace           = "AWS/ApplicationELB"
  metric_name         = "TargetResponseTime"
  extended_statistic  = "p95"
  comparison_operator = "GreaterThanThreshold"
  threshold           = 2
  evaluation_periods  = 3
  period              = 300
  treat_missing_data  = "notBreaching"
  dimensions          = local.dash_tg
  alarm_actions       = local.alarm_actions
  ok_actions          = local.alarm_actions
}
