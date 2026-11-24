#!/usr/bin/env bash
# Valida NEXT_PUBLIC_API_URL antes do build da imagem do frontend. Uso: bash scripts/deploy-frontend.sh [--dry-run | --check]
#   (sem argumento) e --check fazem o mesmo; o build e a publicacao no ECS sao do .github/workflows/deploy.yml
#   (docs/DEPLOY_AWS.md). Impede publicar um bundle apontando para localhost.
#   --dry-run        mostra os passos sem executar nada
# NEXT_PUBLIC_API_URL e embutida no BUILD: precisa apontar para a API publica.
set -euo pipefail

MODE=run
case "${1:-}" in
  "") ;;
  --dry-run) MODE=dry ;;
  --check) MODE=check ;;
  *) echo "uso: bash scripts/deploy-frontend.sh [--dry-run | --check]" >&2; exit 2 ;;
esac
cd "$(dirname "$0")/.."

if [[ $MODE == dry ]]; then
  echo "[dry-run] 1. exigir NEXT_PUBLIC_API_URL definida e nao localhost/127.0.0.1"
    exit 0
fi

URL="${NEXT_PUBLIC_API_URL:-}"
[[ -n "$URL" ]] || { echo "ERRO: NEXT_PUBLIC_API_URL ausente ou vazia" >&2; exit 1; }
if [[ "$URL" =~ ^[a-zA-Z]+://(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)([:/]|$) ]]; then
  echo "ERRO: NEXT_PUBLIC_API_URL aponta para localhost ($URL)" >&2; exit 1
fi
# Avisos, nao erros: as paginas publicas (blog, docs, precos, termos) funcionam sem API, entao
# publicar com a URL provisoria continua permitido; login e dados e que nao funcionam.
if [[ "$URL" =~ (^|[/.])example\.(com|org|net)([:/]|$) ]]; then
  echo "AVISO: NEXT_PUBLIC_API_URL ainda e a URL provisoria ($URL): login e dados nao funcionam ate a API real" >&2
fi
if [[ ! "$URL" =~ ^https:// ]]; then
  echo "AVISO: NEXT_PUBLIC_API_URL nao usa https ($URL): o navegador bloqueia chamadas http a partir de uma pagina https" >&2
fi

echo "NEXT_PUBLIC_API_URL ok: $URL"
