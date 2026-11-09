#!/usr/bin/env bash
# Fumaca pos-deploy do frontend (docs/PIPELINE_FRONTEND.md): GET nas paginas publicas e confere HTTP 200.
# Uso: bash scripts/smoke-frontend.sh <url-base> [--dry-run]     (ou FRONTEND_URL=<url-base>)
# So le paginas publicas (sem login, sem escrita). Login e dados dependem da API: conferir a mao quando ela existir.
set -euo pipefail

DRY=0
BASE=""
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY=1 ;;
    -*) echo "uso: bash scripts/smoke-frontend.sh <url-base> [--dry-run]" >&2; exit 2 ;;
    *) BASE="$arg" ;;
  esac
done
BASE="${BASE:-${FRONTEND_URL:-}}"
BASE="${BASE%/}"
[[ -n "$BASE" ]] || { echo "ERRO: informe a URL base (argumento ou FRONTEND_URL)" >&2; exit 2; }
[[ "$BASE" =~ ^https?:// ]] || { echo "ERRO: a URL base precisa comecar com http:// ou https:// ($BASE)" >&2; exit 2; }

PATHS=(/ /login /precos /terms /privacy)

if [[ $DRY -eq 1 ]]; then
  for p in "${PATHS[@]}"; do echo "[dry-run] GET $BASE$p  (espera 200)"; done
  exit 0
fi

fail=0
for p in "${PATHS[@]}"; do
  # Sem -L: um redirecionamento inesperado e justamente o que a fumaca precisa mostrar.
  code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 20 --retry 2 --retry-delay 3 "$BASE$p" 2>/dev/null || true)"
  code="${code:-000}"
  if [[ "$code" == 200 ]]; then
    printf 'ok    %s  %s\n' "$code" "$p"
  else
    printf 'FALHA %s  %s\n' "$code" "$p" >&2
    fail=1
  fi
done

if [[ $fail -ne 0 ]]; then
  echo "ERRO: a fumaca de $BASE falhou" >&2
  exit 1
fi
echo "fumaca de $BASE: ok"
