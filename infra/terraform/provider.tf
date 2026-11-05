terraform {
  required_version = ">= 1.5.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }

  # Sem backend remoto por enquanto (aplicado manualmente por uma pessoa só).
  # Quando houver mais de um operador ou CI aplicando isso, migre o state pra
  # um backend remoto (ex.: S3 + DynamoDB lock) antes de continuar.
}

provider "aws" {
  region = var.aws_region

  # Nunca credenciais hardcoded aqui. O provider usa, nessa ordem: variáveis
  # de ambiente (AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY/AWS_SESSION_TOKEN),
  # ~/.aws/credentials (via `aws configure`), ou uma role assumida (CI).
  default_tags {
    tags = {
      Project   = "projeto-feedback-prod"
      ManagedBy = "terraform"
    }
  }
}
