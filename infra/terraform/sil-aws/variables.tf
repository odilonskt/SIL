variable "aws_region" {
  description = "Região. A SCP da organização só libera us-east-2 nesta conta."
  type        = string
  default     = "us-east-2"
}

variable "zone_name" {
  description = "Zona do Route 53 que já existe (os registros do SIL entram nela)."
  type        = string
  default     = "odilon.luciano.sh"
}

variable "frontend_url" {
  description = "Origem pública do front (Worker da Cloudflare). Vai para CORS e links de e-mail do backend."
  type        = string
  default     = "https://sil.odilon123c-b5f.workers.dev"
}

variable "api_domain" {
  description = "Origem da API. O Worker do front repassa /api/v1 para cá (o cookie de login é sameSite=strict, então o navegador só fala com o Worker)."
  type        = string
  default     = "api.sil.odilon.luciano.sh"
}

variable "github_repo" {
  description = "owner/repo que pode assumir a role de deploy (environment production)."
  type        = string
  default     = "odilonskt/SIL"
}

variable "github_repo_immutable" {
  description = "Repo no formato de ID imutável do claim `sub` do GitHub (owner@id/repo@id), já aceito na role de deploy. Tirar daqui derruba o deploy do backend se o GitHub emitir esse formato."
  type        = list(string)
  default     = ["odilonskt@171737489/SIL@1117827271"]
}

variable "services_enabled" {
  description = "false cria os serviços ECS com 0 tarefas. Ligue (true) só depois do primeiro push das imagens e do preenchimento do segredo."
  type        = bool
  default     = false
}

variable "app_secret_keys" {
  description = "Chaves do segredo sil/prod/app injetadas no backend. Todas precisam existir no JSON, senão a tarefa não sobe."
  type        = list(string)
  default = [
    "DATABASE_URL", "JWT_SECRET", "JWT_COOKIE_ENCRYPTION_KEY", "LOG_PII_HMAC_KEY", "CREDENTIAL_ENCRYPTION_KEY", "FRONTEND_PROXY_SECRET",
    "GEMINI_API_KEY", "GEMINI_CONTENT_MODEL", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "MERCADOPAGO_ACCESS_TOKEN", "MERCADOPAGO_WEBHOOK_SECRET", "PAYMENT_ALERT_EMAIL",
    "TELEGRAM_BOT_TOKEN", "TELEGRAM_BOT_USERNAME", "TELEGRAM_WEBHOOK_SECRET",
    "DISCORD_APPLICATION_ID", "DISCORD_BOT_TOKEN", "DISCORD_PUBLIC_KEY", "DISCORD_WEBHOOK_URL",
    "TIKTOK_SHOP_APP_KEY", "TIKTOK_SHOP_APP_SECRET",
    "SMTP_HOST", "SMTP_PORT", "SMTP_SECURE", "SMTP_USER", "SMTP_PASSWORD", "MAIL_FROM",
    # Obrigatório em produção desde o upload de imagem do canvas: sem ele o backend não sobe.
    "CANVAS_UPLOAD_URL_SECRET",
  ]
}

variable "db_instance_class" {
  type    = string
  default = "db.t4g.micro"
}

variable "redis_node_type" {
  type    = string
  default = "cache.t4g.micro"
}

variable "alert_emails" {
  description = "E-mails dos alertas (alarmes do CloudWatch no SNS, orçamento e anomalia de custo). Vazio = os alarmes existem, mas ninguém é avisado."
  type        = list(string)
  default     = []
}

variable "monthly_budget_usd" {
  description = "Teto mensal do orçamento da AWS (USD). 110 cobre a ESTIMATIVA de ~US$ 90-100/mês da stack; é estimativa, confira na fatura. Só vale com alert_emails preenchido."
  type        = number
  default     = 110
}

variable "db_backup_retention_days" {
  description = "Dias de backup automático do RDS. Conta no plano gratuito aceita no máximo 1; em produção use 7 ou mais."
  type        = number
  default     = 7
}

# Aviso (não bloqueia o apply): sem e-mail, orçamento e detecção de anomalia de custo nem são criados.
check "alert_emails_configurado" {
  assert {
    condition     = length(var.alert_emails) > 0
    error_message = "alert_emails está vazio: o orçamento mensal e o alerta de anomalia de custo NÃO são criados e os alarmes do CloudWatch não avisam ninguém. Preencha alert_emails no terraform.tfvars."
  }
}
