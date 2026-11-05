variable "aws_region" {
  description = "Região AWS onde os recursos são criados."
  type        = string
  default     = "sa-east-1"
}

variable "environment" {
  description = "Nome do ambiente (sufixo do bucket e das tags)."
  type        = string
  default     = "production"
}

variable "bucket_name" {
  description = <<-EOT
    Nome do bucket S3 que guarda as imagens de produto/upload de usuário.
    Bucket names são globalmente únicos na AWS: ajuste antes do primeiro apply.
  EOT
  type        = string
  default     = "projeto-feedback-prod-images"
}

variable "frontend_origins" {
  description = "Origens (URLs do frontend) autorizadas no CORS do bucket, para upload direto via URL pré-assinada."
  type        = list(string)
  default     = ["http://localhost:3000"]
}

variable "image_object_expiration_days" {
  description = <<-EOT
    Dias até expirar objetos no prefixo `tmp/` (uploads não confirmados/descartados).
    0 desativa essa lifecycle rule. Objetos fora de `tmp/` nunca expiram por aqui.
  EOT
  type        = number
  default     = 7
}

variable "enable_versioning" {
  description = "Liga o versionamento do bucket (recomendado em produção; custa um pouco mais de armazenamento)."
  type        = bool
  default     = true
}

variable "monthly_budget_usd" {
  description = "Teto mensal de gasto da conta AWS (USD) que dispara o alarme de custo."
  type        = number
  default     = 20
}

variable "budget_alert_emails" {
  description = "E-mails que recebem o alerta de orçamento (80% e 100% do teto, e previsão de estouro)."
  type        = list(string)

  validation {
    condition     = length(var.budget_alert_emails) > 0
    error_message = "Informe pelo menos um e-mail em budget_alert_emails antes de aplicar."
  }
}
