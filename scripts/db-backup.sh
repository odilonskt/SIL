#!/usr/bin/env bash
# Backup e restauração do Postgres (formato custom do pg_dump, restaurado com pg_restore).
#
# Uso:
#   scripts/db-backup.sh backup  <arquivo.dump>
#   scripts/db-backup.sh restore <arquivo.dump>      (exige CONFIRM_RESTORE=yes)
#
# Alvo (padrão: serviço `postgres` do docker-compose.prod.yml):
#   DB_BACKUP_COMPOSE_FILE  arquivo do compose           (padrão: docker-compose.prod.yml)
#   DB_BACKUP_SERVICE       nome do serviço no compose   (padrão: postgres)
#   DB_BACKUP_CONTAINER     se definido, usa `docker exec` direto nesse container (ex.: um Postgres
#                           descartável de teste) em vez do compose
#
# Usuário e banco vêm das variáveis POSTGRES_USER / POSTGRES_DB do próprio container, então o script
# não precisa de segredos. Teste SEMPRE contra um banco descartável antes de confiar no procedimento:
# veja "Backup e restauração" em docs/DEPLOY.md. Nunca rode `restore` contra produção sem querer:
# `pg_restore --clean` apaga os objetos existentes antes de recriá-los.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

COMPOSE_FILE="${DB_BACKUP_COMPOSE_FILE:-docker-compose.prod.yml}"
SERVICE="${DB_BACKUP_SERVICE:-postgres}"
CONTAINER="${DB_BACKUP_CONTAINER:-}"

usage() {
  sed -n '2,17p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
  exit "${1:-1}"
}

# Executa um comando dentro do container do Postgres, repassando stdin (-i / -T).
pg_exec() {
  if [ -n "$CONTAINER" ]; then
    docker exec -i "$CONTAINER" "$@"
  else
    (cd "$PROJECT_ROOT" && docker compose -f "$COMPOSE_FILE" exec -T "$SERVICE" "$@")
  fi
}

do_backup() {
  local file="$1" tmp
  tmp="${file}.partial"
  mkdir -p "$(dirname "$file")"
  # sh -c para ler POSTGRES_USER/POSTGRES_DB do ambiente do container.
  if ! pg_exec sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$tmp"; then
    rm -f "$tmp"
    echo "Falha no pg_dump; nenhum arquivo de backup foi gerado." >&2
    exit 1
  fi
  if [ ! -s "$tmp" ]; then
    rm -f "$tmp"
    echo "pg_dump gerou um arquivo vazio; backup descartado." >&2
    exit 1
  fi
  mv "$tmp" "$file"
  echo "Backup gravado em $file ($(wc -c < "$file") bytes)"
}

do_restore() {
  local file="$1"
  if [ ! -s "$file" ]; then
    echo "Arquivo de backup não encontrado ou vazio: $file" >&2
    exit 1
  fi
  if [ "${CONFIRM_RESTORE:-}" != "yes" ]; then
    echo "Restore sobrescreve objetos do banco alvo (pg_restore --clean)." >&2
    echo "Confirme que o alvo é um banco DESCARTÁVEL (ou que você quer mesmo restaurar) e rode de novo com CONFIRM_RESTORE=yes." >&2
    exit 1
  fi
  pg_exec sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner --exit-on-error' < "$file"
  echo "Restore concluído a partir de $file"
}

case "${1:-}" in
  backup)
    [ $# -eq 2 ] || usage 1
    do_backup "$2"
    ;;
  restore)
    [ $# -eq 2 ] || usage 1
    do_restore "$2"
    ;;
  -h|--help|help)
    usage 0
    ;;
  *)
    usage 1
    ;;
esac
