# Bucket privado para imagens de produto / upload de usuário.
#
# Decisão: o bucket NUNCA fica público (bloqueio total de acesso público
# abaixo). As imagens são servidas por URL pré-assinada (presigned GET,
# curta duração) gerada pelo backend, não por um endpoint público do bucket
# nem por ACL pública em objeto. Isso evita enumeração de objetos e permite
# revogar acesso a qualquer momento sem mexer em ACL por arquivo. Se no
# futuro o volume justificar, trocar por CloudFront + Origin Access Control
# na frente do bucket (CDN + cache), mantendo o bucket privado do mesmo jeito.

resource "aws_s3_bucket" "images" {
  bucket = "${var.bucket_name}-${var.environment}"
}

resource "aws_s3_bucket_public_access_block" "images" {
  bucket = aws_s3_bucket.images.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "images" {
  bucket = aws_s3_bucket.images.id

  versioning_configuration {
    status = var.enable_versioning ? "Enabled" : "Suspended"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "images" {
  bucket = aws_s3_bucket.images.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
    bucket_key_enabled = true
  }
}

resource "aws_s3_bucket_cors_configuration" "images" {
  bucket = aws_s3_bucket.images.id

  cors_rule {
    allowed_methods = ["PUT", "GET"]
    allowed_origins = var.frontend_origins
    allowed_headers = ["*"]
    expose_headers  = ["ETag"]
    max_age_seconds = 3000
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "images" {
  count  = var.image_object_expiration_days > 0 ? 1 : 0
  bucket = aws_s3_bucket.images.id

  rule {
    id     = "expire-unconfirmed-uploads"
    status = "Enabled"

    # Só o prefixo tmp/: o backend grava ali antes de confirmar o upload
    # (ex.: associar a imagem a um produto). O que nunca é confirmado expira
    # sozinho; o que é confirmado deve ser movido/copiado pra fora de tmp/.
    filter {
      prefix = "tmp/"
    }

    expiration {
      days = var.image_object_expiration_days
    }

    # Limpa também versões antigas de uploads descartados, se o versionamento estiver ligado.
    noncurrent_version_expiration {
      noncurrent_days = var.image_object_expiration_days
    }
  }
}

# Política mínima que a identidade do backend (usuário ou role IAM, criada
# fora deste módulo) precisa ter pra usar o bucket. Não criamos o usuário
# IAM nem a access key aqui de propósito: uma secret key gerada pelo
# Terraform fica gravada em texto claro no state. Crie a identidade (usuário
# ou role) manualmente ou em outro módulo com state protegido, e anexe esta
# política a ela.
data "aws_iam_policy_document" "images_backend_access" {
  statement {
    sid    = "ImagesReadWrite"
    effect = "Allow"
    actions = [
      "s3:PutObject",
      "s3:GetObject",
      "s3:DeleteObject",
    ]
    resources = ["${aws_s3_bucket.images.arn}/*"]
  }

  statement {
    sid    = "ImagesListBucket"
    effect = "Allow"
    actions = [
      "s3:ListBucket",
    ]
    resources = [aws_s3_bucket.images.arn]
  }
}
