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

variable "app_domain" {
  type    = string
  default = "sil.odilon.luciano.sh"
}

variable "api_domain" {
  description = "Precisa ficar sob o mesmo domínio do app: o cookie de login é sameSite=strict."
  type        = string
  default     = "api.sil.odilon.luciano.sh"
}

variable "github_repo" {
  description = "owner/repo que pode assumir a role de deploy (environment production)."
  type        = string
  default     = "odilonskt/SIL"
}

variable "services_enabled" {
  description = "false cria os serviços ECS com 0 tarefas. Ligue (true) só depois do primeiro push das imagens e do preenchimento do segredo."
  type        = bool
  default     = false
}

variable "app_secret_keys" {
  description = "Chaves do segredo sil/prod/app injetadas no backend. Todas precisam existir no JSON, senão a tarefa não sobe."
  type        = list(string)
  default     = ["DATABASE_URL", "JWT_SECRET", "JWT_COOKIE_ENCRYPTION_KEY", "LOG_PII_HMAC_KEY", "CREDENTIAL_ENCRYPTION_KEY", "GEMINI_API_KEY"]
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
  description = "E-mails do alerta de custo. Vazio = não cria o orçamento."
  type        = list(string)
  default     = []
}

variable "monthly_budget_usd" {
  type    = number
  default = 80
}

variable "db_backup_retention_days" {
  description = "Dias de backup automático do RDS. Conta no plano gratuito aceita no máximo 1; em produção use 7 ou mais."
  type        = number
  default     = 7
}
