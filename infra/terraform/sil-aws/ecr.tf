resource "aws_ecr_repository" "sil" {
  for_each             = toset(["sil-backend"])
  name                 = each.value
  image_tag_mutability = "IMMUTABLE"

  image_scanning_configuration {
    scan_on_push = true
  }
}

resource "aws_ecr_lifecycle_policy" "sil" {
  for_each   = aws_ecr_repository.sil
  repository = each.value.name
  policy = jsonencode({
    # Economia estimada: centavos/mês (US$0,10/GB-mês); o ganho é higiene. 10 imagens cobrem rollback.
    rules = [
      {
        rulePriority = 1
        description  = "expirar sem tag após 7 dias"
        selection    = { tagStatus = "untagged", countType = "sinceImagePushed", countUnit = "days", countNumber = 7 }
        action       = { type = "expire" }
      },
      {
        rulePriority = 2
        description  = "manter as últimas 10 imagens"
        selection    = { tagStatus = "any", countType = "imageCountMoreThan", countNumber = 10 }
        action       = { type = "expire" }
      },
    ]
  })
}
