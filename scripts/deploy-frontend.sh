#!/usr/bin/env bash
# Deploy do frontend na Cloudflare Workers (OpenNext). Uso: bash scripts/deploy-frontend.sh [--dry-run]
# NEXT_PUBLIC_API_URL e embutida no BUILD: precisa apontar para a API publica.
# Exige o script `deploy:cf` em packages/frontend (build OpenNext + wrangler deploy).
set -euo pipefail

DRY=0
[[ "${1:-}" == "--dry-run" ]] && DRY=1
cd "$(dirname "$0")/.."

if [[ $DRY -eq 1 ]]; then
  echo "[dry-run] 1. exigir NEXT_PUBLIC_API_URL definida e nao localhost/127.0.0.1"
  echo "[dry-run] 2. yarn --cwd packages/frontend deploy:cf"
  exit 0
fi

URL="${NEXT_PUBLIC_API_URL:-}"
[[ -n "$URL" ]] || { echo "ERRO: NEXT_PUBLIC_API_URL ausente ou vazia" >&2; exit 1; }
if [[ "$URL" =~ ^[a-zA-Z]+://(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)([:/]|$) ]]; then
  echo "ERRO: NEXT_PUBLIC_API_URL aponta para localhost ($URL)" >&2; exit 1
fi

exec yarn --cwd packages/frontend deploy:cf
