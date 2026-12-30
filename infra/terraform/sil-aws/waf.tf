# WAF na frente do ALB: regras gerenciadas da AWS e um teto de requisições por IP. Custo aproximado: US$ 5/mês pela ACL
# + US$ 1 por regra + US$ 0,60 por milhão de requisições. Desligue com enable_waf = false.
variable "enable_waf" {
  type    = bool
  default = true
}

variable "waf_rate_limit" {
  description = "Máximo de requisições por IP em 5 minutos antes do bloqueio. Hoje todo tráfego do site passa pelo Worker da Cloudflare, então o IP de origem é o da Cloudflare: o teto é folgado de propósito (anti-inundação; 10000 em 5 min ≈ 33 req/s por IP de saída). Depois de x-sil-client-ip chegar ao backend o throttler da aplicação já limita por usuário; o WAF só vê a Cloudflare. Com domínio próprio e API direta, reduza."
  type        = number
  default     = 10000
}

locals {
  waf_exempt_paths = {
    AWSManagedRulesCommonRuleSet          = ["/api/v1/telegram-bot/webhook", "/api/v1/payments/webhooks/mercadopago"]
    AWSManagedRulesAmazonIpReputationList = ["/api/v1/payments/webhooks/mercadopago"]
  }
}

resource "aws_wafv2_web_acl" "sil" {
  count = var.enable_waf ? 1 : 0
  name  = "sil"
  scope = "REGIONAL"

  default_action {
    allow {}
  }

  dynamic "rule" {
    for_each = {
      AWSManagedRulesCommonRuleSet          = 10
      AWSManagedRulesKnownBadInputsRuleSet  = 20
      AWSManagedRulesAmazonIpReputationList = 30
    }
    content {
      name     = rule.key
      priority = rule.value
      # A lista de reputação de IP pode pegar IPs de saída da Cloudflare (todo o tráfego do site passa por eles): só contar
      # até medir no CloudWatch (métrica sil-AWSManagedRulesAmazonIpReputationList) e então trocar para bloquear.
      override_action {
        dynamic "none" {
          for_each = rule.key == "AWSManagedRulesAmazonIpReputationList" ? [] : [1]
          content {}
        }
        dynamic "count" {
          for_each = rule.key == "AWSManagedRulesAmazonIpReputationList" ? [1] : []
          content {}
        }
      }
      statement {
        managed_rule_group_statement {
          name        = rule.key
          vendor_name = "AWS"

          # Webhooks de terceiros ficam fora de grupos que os barram: o Telegram chama sem User-Agent (CommonRuleSet,
          # NoUserAgent_HEADER) e o Mercado Pago pode cair na lista de reputação de IP e no CommonRuleSet (notificação automática). Cada
          # caminho único sai só dos grupos listados em local.waf_exempt_paths. Quem protege a rota é a assinatura/segredo
          # verificada no backend (x-telegram-bot-api-secret-token, x-signature), não o WAF.
          dynamic "scope_down_statement" {
            for_each = length(lookup(local.waf_exempt_paths, rule.key, [])) > 0 ? [1] : []
            content {
              not_statement {
                statement {
                  dynamic "byte_match_statement" {
                    for_each = length(local.waf_exempt_paths[rule.key]) == 1 ? local.waf_exempt_paths[rule.key] : []
                    content {
                      search_string         = byte_match_statement.value
                      positional_constraint = "EXACTLY"
                      field_to_match {
                        uri_path {}
                      }
                      text_transformation {
                        priority = 0
                        type     = "NONE"
                      }
                    }
                  }
                  dynamic "or_statement" {
                    for_each = length(local.waf_exempt_paths[rule.key]) > 1 ? [1] : []
                    content {
                      dynamic "statement" {
                        for_each = local.waf_exempt_paths[rule.key]
                        content {
                          byte_match_statement {
                            search_string         = statement.value
                            positional_constraint = "EXACTLY"
                            field_to_match {
                              uri_path {}
                            }
                            text_transformation {
                              priority = 0
                              type     = "NONE"
                            }
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }

          # O texto dos posts dos usuários (links, HTML, corpos grandes) dispara estas duas: só contar, não bloquear.
          dynamic "rule_action_override" {
            for_each = rule.key == "AWSManagedRulesCommonRuleSet" ? ["SizeRestrictions_BODY", "CrossSiteScripting_BODY"] : []
            content {
              name = rule_action_override.value
              action_to_use {
                count {}
              }
            }
          }
        }
      }
      visibility_config {
        cloudwatch_metrics_enabled = true
        metric_name                = "sil-${rule.key}"
        sampled_requests_enabled   = true
      }
    }
  }

  rule {
    name     = "rate-limit-por-ip"
    priority = 40
    action {
      block {}
    }
    statement {
      rate_based_statement {
        limit              = var.waf_rate_limit
        aggregate_key_type = "IP"
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "sil-rate-limit"
      sampled_requests_enabled   = true
    }
  }

  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = "sil"
    sampled_requests_enabled   = true
  }
}

resource "aws_wafv2_web_acl_association" "alb" {
  count        = var.enable_waf ? 1 : 0
  resource_arn = aws_lb.sil.arn
  web_acl_arn  = aws_wafv2_web_acl.sil[0].arn
}
