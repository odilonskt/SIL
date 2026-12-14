# Detecção de anomalia de custo (Cost Anomaly Detection é gratuito).
# O orçamento sil-monthly-cost (github.tf) avisa por limite fixo; isto avisa por desvio
# do padrão (ex.: NAT, tráfego ou tarefas fugindo do normal) antes de o limite estourar.
# Sem alarme em EstimatedCharges de propósito: exige us-east-1 + SNS + billing alerts
# e duplicaria os Budgets (que já têm ACTUAL 80/100% e FORECASTED 100%).

variable "anomaly_threshold_usd" {
  description = "Impacto total mínimo (USD) para alertar uma anomalia de custo."
  type        = number
  default     = 5
}

resource "aws_ce_anomaly_monitor" "sil" {
  count             = length(var.alert_emails) > 0 ? 1 : 0
  name              = "sil-services"
  monitor_type      = "DIMENSIONAL"
  monitor_dimension = "SERVICE"
}

resource "aws_ce_anomaly_subscription" "sil" {
  count = length(var.alert_emails) > 0 ? 1 : 0
  name  = "sil-anomalias"
  # E-mail só aceita DAILY ou WEEKLY (IMMEDIATE exige SNS).
  frequency        = "DAILY"
  monitor_arn_list = [aws_ce_anomaly_monitor.sil[0].arn]

  dynamic "subscriber" {
    for_each = var.alert_emails
    content {
      type    = "EMAIL"
      address = subscriber.value
    }
  }

  threshold_expression {
    dimension {
      key           = "ANOMALY_TOTAL_IMPACT_ABSOLUTE"
      match_options = ["GREATER_THAN_OR_EQUAL"]
      values        = [tostring(var.anomaly_threshold_usd)]
    }
  }
}
