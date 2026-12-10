resource "aws_ecr_repository" "sil" {
  for_each             = toset(["sil-backend", "sil-frontend"])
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
    rules = [{
      rulePriority = 1
      description  = "manter as últimas 30 imagens"
      selection    = { tagStatus = "any", countType = "imageCountMoreThan", countNumber = 30 }
      action       = { type = "expire" }
    }]
  })
}
