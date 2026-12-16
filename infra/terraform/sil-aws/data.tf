# ---- Postgres (a senha do admin fica no Secrets Manager, gerida pela RDS: não passa pelo state) ----
# A RDS rotaciona essa senha sozinha: o app NÃO pode usá-la no DATABASE_URL (use um role próprio; README, passo 2).
resource "aws_db_subnet_group" "sil" {
  name       = "sil"
  subnet_ids = data.aws_subnets.default.ids
}

resource "aws_db_instance" "sil" {
  identifier                  = "sil-prod"
  engine                      = "postgres"
  engine_version              = "15"
  instance_class              = var.db_instance_class
  allocated_storage           = 20
  max_allocated_storage       = 50
  storage_type                = "gp3"
  storage_encrypted           = true
  db_name                     = "sil"
  username                    = "sil_admin"
  manage_master_user_password = true
  db_subnet_group_name        = aws_db_subnet_group.sil.name
  vpc_security_group_ids      = [aws_security_group.db.id]
  publicly_accessible         = false
  multi_az                    = false # shortcut: instância única, ligue Multi-AZ quando houver receita.
  backup_retention_period     = var.db_backup_retention_days
  copy_tags_to_snapshot       = true
  deletion_protection         = true
  skip_final_snapshot         = false
  final_snapshot_identifier   = "sil-prod-final"
  auto_minor_version_upgrade  = true
}

# ---- Redis (BullMQ exige noeviction) ----
resource "aws_elasticache_subnet_group" "sil" {
  name       = "sil"
  subnet_ids = data.aws_subnets.default.ids
}

resource "aws_elasticache_parameter_group" "sil" {
  name   = "sil-redis7"
  family = "redis7"

  parameter {
    name  = "maxmemory-policy"
    value = "noeviction"
  }
}

resource "random_password" "redis" {
  length  = 40
  special = false
}

resource "aws_elasticache_replication_group" "sil" {
  replication_group_id       = "sil-prod"
  description                = "SIL BullMQ e rate limit"
  engine                     = "redis"
  engine_version             = "7.1"
  node_type                  = var.redis_node_type
  num_cache_clusters         = 1
  port                       = 6379
  parameter_group_name       = aws_elasticache_parameter_group.sil.name
  subnet_group_name          = aws_elasticache_subnet_group.sil.name
  security_group_ids         = [aws_security_group.redis.id]
  at_rest_encryption_enabled = true
  transit_encryption_enabled = true
  auth_token                 = random_password.redis.result
  snapshot_retention_limit   = 1
  automatic_failover_enabled = false
}

# ---- Segredos ----
# sil/prod/app: só a casca. Os valores entram pelo wizard (scripts/wizard-aws-migracao.sh), nunca pelo Terraform.
resource "aws_secretsmanager_secret" "app" {
  name                    = "sil/prod/app"
  recovery_window_in_days = 7
}

resource "aws_secretsmanager_secret" "redis_url" {
  name                    = "sil/prod/redis-url"
  recovery_window_in_days = 7
}

resource "aws_secretsmanager_secret_version" "redis_url" {
  secret_id     = aws_secretsmanager_secret.redis_url.id
  secret_string = "rediss://:${random_password.redis.result}@${aws_elasticache_replication_group.sil.primary_endpoint_address}:6379"
}

# ---- Avatares (o disco do Fargate some a cada deploy) ----
resource "aws_efs_file_system" "uploads" {
  encrypted = true
  lifecycle_policy {
    transition_to_ia = "AFTER_30_DAYS"
  }
}

resource "aws_efs_mount_target" "uploads" {
  for_each        = toset(data.aws_subnets.default.ids)
  file_system_id  = aws_efs_file_system.uploads.id
  subnet_id       = each.value
  security_groups = [aws_security_group.efs.id]
}

resource "aws_efs_access_point" "uploads" {
  file_system_id = aws_efs_file_system.uploads.id

  posix_user {
    uid = 1000
    gid = 1000
  }
  root_directory {
    path = "/uploads"
    creation_info {
      owner_uid   = 1000
      owner_gid   = 1000
      permissions = "0755"
    }
  }
}

# Artes do canvas (CANVAS_UPLOAD_DIR, privado): mesmo EFS, subdiretório próprio, para sobreviver aos deploys.
resource "aws_efs_access_point" "canvas" {
  file_system_id = aws_efs_file_system.uploads.id

  posix_user {
    uid = 1000
    gid = 1000
  }
  root_directory {
    path = "/canvas-uploads"
    creation_info {
      owner_uid   = 1000
      owner_gid   = 1000
      permissions = "0755"
    }
  }
}
