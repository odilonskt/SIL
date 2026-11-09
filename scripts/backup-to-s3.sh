#!/usr/bin/env bash
# Backup diário do Postgres e dos avatares para o S3 (openspec/changes/deploy-backend-aws, design.md Decisão 5).
#
# Uso (na EC2 de produção, pelo timer deploy/aws/sil-backup.timer):
#   BACKUP_S3_BUCKET=<bucket> scripts/backup-to-s3.sh
#
# Credencial: só o papel IAM da instância (s3:PutObject no bucket). Nenhuma chave da AWS no disco.
# Restauração: baixe o .dump e use scripts/db-backup.sh restore num Postgres descartável primeiro.
set -euo pipefail

: "${BACKUP_S3_BUCKET:?defina BACKUP_S3_BUCKET}"
PG_CONTAINER="${BACKUP_PG_CONTAINER:-feedback-postgres-prod}"
API_CONTAINER="${BACKUP_API_CONTAINER:-feedback-backend-prod}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
STAMP="$(date -u +%Y-%m-%d)"
WORK="$(mktemp -d "${TMPDIR:-/var/tmp}/sil-backup.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT

# docker exec direto no container: o compose exigiria interpolar o .env.production inteiro só para isto.
DB_BACKUP_CONTAINER="$PG_CONTAINER" "$SCRIPT_DIR/db-backup.sh" backup "$WORK/db-$STAMP.dump"
docker exec "$API_CONTAINER" tar -czf - -C /app/packages/backend uploads > "$WORK/uploads-$STAMP.tar.gz"

for f in "db-$STAMP.dump" "uploads-$STAMP.tar.gz"; do
  aws s3 cp --only-show-errors "$WORK/$f" "s3://$BACKUP_S3_BUCKET/$STAMP/$f"
done

echo "backup $STAMP enviado para s3://$BACKUP_S3_BUCKET/$STAMP/"
