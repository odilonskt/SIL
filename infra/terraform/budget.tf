# Alarme de custo da conta inteira (não só do bucket): AWS Budgets manda
# e-mail em 80% e 100% do teto mensal, e uma previsão de estouro se a
# tendência de gasto do mês for passar do teto antes do fim dele. Simples de
# propósito — não precisa de SNS nem CloudWatch billing alarm pra isso.

resource "aws_budgets_budget" "monthly_cost" {
  name         = "${var.environment}-monthly-cost-guard"
  budget_type  = "COST"
  limit_amount = tostring(var.monthly_budget_usd)
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 80
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = var.budget_alert_emails
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = var.budget_alert_emails
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = var.budget_alert_emails
  }
}
