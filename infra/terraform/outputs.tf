output "images_bucket_name" {
  description = "Nome do bucket S3 de imagens. Vai em AWS_S3_BUCKET_IMAGES no backend."
  value       = aws_s3_bucket.images.bucket
}

output "images_bucket_arn" {
  value = aws_s3_bucket.images.arn
}

output "images_backend_iam_policy_json" {
  description = "Política mínima (JSON) pra anexar à identidade IAM (usuário ou role) usada pelo backend."
  value       = data.aws_iam_policy_document.images_backend_access.json
}

output "budget_name" {
  value = aws_budgets_budget.monthly_cost.name
}
