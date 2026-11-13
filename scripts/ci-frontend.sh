#!/usr/bin/env bash
# Pipeline do frontend: a mesma em CI e na sua maquina (docs/PIPELINE_FRONTEND.md).
# Uso: bash scripts/ci-frontend.sh [lint|verify|build|cloudflare|all] [--dry-run]
#   lint        so o lint (rapido com LINT_SCOPE=changed)
#   verify      lint (so erros), type-check e testes do frontend            (padrao)
#   build       next build
#   cloudflare  build OpenNext + `wrangler deploy --dry-run` (valida o bundle do Worker, nao publica)
#   all         verify + cloudflare (o build da Cloudflare ja inclui o next build)
#   --dry-run   mostra os comandos de cada etapa sem executar nada
#
# Variaveis (todas opcionais):
#   LINT_SCOPE     changed | all. Padrao: all com CI=true, senao changed (arquivos do frontend que mudaram contra
#                  BASE_REF, mais o que esta sem commit). O ESLint do frontend inteiro leva ~7 min e ~2 GB de RAM.
#   LINT_STRICT    1 faz o lint "all" reprovar. Padrao 0: o frontend ainda tem ~113 erros de ESLint antigos
#                  (consultivo, como em pr-validation.yml). No modo "changed" os erros sempre reprovam.
#   BASE_REF       base do "changed". Padrao origin/develop.
#   JEST_WORKERS   workers do jest. Padrao 2 com CI=true, senao 1 (a maquina local nao pode travar).
#   NEXT_PUBLIC_API_URL  embutida no bundle. Padrao https://api.example.com: aqui so se valida o build, quem
#                  publica e o Workers Builds, que reprova URL vazia/localhost (scripts/deploy-frontend.sh --check).
set -euo pipefail

STAGE=verify
DRY=0
for arg in "$@"; do
  case "$arg" in
    lint | verify | build | cloudflare | all) STAGE="$arg" ;;
    --dry-run) DRY=1 ;;
    *) echo "uso: bash scripts/ci-frontend.sh [lint|verify|build|cloudflare|all] [--dry-run]" >&2; exit 2 ;;
  esac
done
cd "$(dirname "$0")/.."

IN_CI="${CI:-}"
LINT_SCOPE="${LINT_SCOPE:-$([[ -n "$IN_CI" ]] && echo all || echo changed)}"
LINT_STRICT="${LINT_STRICT:-0}"
BASE_REF="${BASE_REF:-origin/develop}"
JEST_WORKERS="${JEST_WORKERS:-$([[ -n "$IN_CI" ]] && echo 2 || echo 1)}"
export NEXT_PUBLIC_API_URL="${NEXT_PUBLIC_API_URL:-https://api.example.com}"
FE="packages/frontend"

step() { echo; echo "==> $*"; }
# Em --dry-run so imprime; senao executa.
run() {
  if [[ $DRY -eq 1 ]]; then echo "[dry-run] $*"; else "$@"; fi
}

changed_frontend_sources() {
  {
    git diff --name-only --diff-filter=ACMR "$BASE_REF"...HEAD -- "$FE" 2>/dev/null || true
    git diff --name-only --diff-filter=ACMR HEAD -- "$FE" 2>/dev/null || true
  } | sort -u | grep -E '\.(ts|tsx|js|jsx|mjs)$' | grep -vE '(^|/)(\.next|\.open-next|\.wrangler|node_modules)/' || true
}

stage_lint() {
  step "lint ($LINT_SCOPE)"
  if [[ "$LINT_SCOPE" == all ]]; then
    if [[ $DRY -eq 1 ]]; then
      echo "[dry-run] yarn --cwd $FE lint --quiet   (reprova so com LINT_STRICT=1; ~7 min e ~2 GB de RAM)"
      return
    fi
    if yarn --cwd "$FE" lint --quiet; then return; fi
    if [[ "$LINT_STRICT" == 1 ]]; then echo "ERRO: lint com erros e LINT_STRICT=1" >&2; return 1; fi
    echo "AVISO: o lint do frontend tem erros antigos (consultivo); use LINT_STRICT=1 para reprovar" >&2
    return
  fi
  local files
  files="$(changed_frontend_sources)"
  if [[ -z "$files" ]]; then
    echo "nenhum arquivo do frontend mudou contra $BASE_REF: lint pulado"
    return
  fi
  # Caminhos relativos ao pacote, que e onde o ESLint roda.
  local rel=()
  while IFS= read -r f; do rel+=("${f#"$FE"/}"); done <<<"$files"
  echo "${#rel[@]} arquivo(s) mudado(s)"
  run yarn --cwd "$FE" eslint --quiet --no-warn-ignored "${rel[@]}"
}

stage_verify() {
  stage_lint
  step "type-check"
  run yarn --cwd "$FE" type-check
  step "testes (jest, $JEST_WORKERS worker(s))"
  run yarn --cwd "$FE" jest --ci --maxWorkers="$JEST_WORKERS"
}

stage_build() {
  step "next build"
  run bash scripts/deploy-frontend.sh --check
  run yarn --cwd "$FE" build
}

stage_cloudflare() {
  step "bundle da Cloudflare (OpenNext + wrangler --dry-run)"
  run bash scripts/deploy-frontend.sh --check
  run yarn --cwd "$FE" opennextjs-cloudflare build
  if [[ $DRY -eq 1 ]]; then
    echo "[dry-run] (cd $FE && yarn wrangler deploy --dry-run --outdir .wrangler/dry-run)"
    return
  fi
  local log
  log="$(mktemp)"
  # Valida a config e o bundle do Worker sem publicar nem exigir credencial.
  (cd "$FE" && yarn wrangler deploy --dry-run --outdir .wrangler/dry-run) 2>&1 | tee "$log"
  echo
  grep -E 'Total Upload' "$log" || echo "AVISO: o wrangler nao imprimiu o tamanho do bundle (Total Upload)"
  rm -f "$log"
}

case "$STAGE" in
  lint) stage_lint ;;
  verify) stage_verify ;;
  build) stage_build ;;
  cloudflare) stage_cloudflare ;;
  all) stage_verify; stage_cloudflare ;;
esac

echo
echo "pipeline do frontend ($STAGE): ok"
