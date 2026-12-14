terraform {
  required_version = ">= 1.5.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.81, < 6.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }
  # State local (uma pessoa aplica). Ele guarda o token do Redis: não commite, não compartilhe.
  # Migre para S3 + lock antes de ter CI ou mais de um operador.
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project   = "sil"
      Env       = "production"
      ManagedBy = "terraform"
    }
  }
}

data "aws_caller_identity" "me" {}
