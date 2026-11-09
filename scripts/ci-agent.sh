#!/usr/bin/env bash
# Validacao local para agentes (e para quem trabalha sem o GitHub Actions): docs/CI_AGENTES.md.
# Uso: bash scripts/ci-agent.sh <etapa> [--pr N] [--full] [--dry-run]
#
# Etapas (leves, so leem o git e o gh):
#   conflicts   simula o merge da branch atual (ou do PR N) na origin/develop, sem alterar nada
#   migrations  migrations novas: depois da ultima da develop, nenhuma existente editada ou apagada, SQL de risco
#   pr          confere o PR N: sem `Closes`, com `Refs`, secoes Verificado/Nao verificado, sem conflito
# Etapas pesadas (uma por vez na maquina, ver "Protecao da maquina"):
#   backend     tsc + ESLint dos arquivos alterados + jest dos testes relacionados a eles
#   frontend    scripts/ci-frontend.sh verify (so se o frontend mudou)
#   e2e         e2e do AppModule sem Postgres/Redis (o teste de /status falha sem Redis: esperado)
#   full        suite completa do backend (~10 min)
#   all         conflicts, migrations, backend, frontend e e2e (so as que se aplicam); com --full inclui `full`
#   setup       cria os symlinks de node_modules e o client do Prisma neste worktree (as etapas pesadas ja fazem isso sozinhas)
#   teardown    remove esses symlinks (sempre antes de `git add`)
#
# Protecao da maquina: as etapas pesadas entram numa FILA (flock em $CI_AGENT_LOCK, padrao /tmp/sil-ci-heavy.lock):
# dois agentes nunca rodam jest ao mesmo tempo. Recusam rodar com menos de MIN_FREE_MB (padrao 1500) de RAM livre
# (CI_AGENT_FORCE=1 ignora) e rodam com `nice -n 19` e 1 worker.
# Variaveis: BASE_REF (padrao origin/develop), MIN_FREE_MB, CI_AGENT_LOCK, CI_AGENT_LOCK_WAIT (s, padrao 1800).
set -uo pipefail

usage() { sed -n '2,24p' "$0" >&2; }

STAGE="${1:-}"
[[ -n "$STAGE" ]] && shift
PR=""
DRY=0
FULL=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --pr) PR="${2:-}"; [[ "$PR" =~ ^[0-9]+$ ]] || { echo "ERRO: --pr exige o numero do PR" >&2; exit 2; }; shift 2 ;;
    --dry-run) DRY=1; shift ;;
    --full) FULL=1; shift ;;
    *) usage; exit 2 ;;
  esac
done
case "$STAGE" in conflicts | migrations | pr | backend | frontend | e2e | full | all | setup | teardown) ;; *) usage; exit 2 ;; esac

ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"
MAIN="$(git worktree list --porcelain | sed -n '1s/^worktree //p')"
BASE_REF="${BASE_REF:-origin/develop}"
MIN_FREE_MB="${MIN_FREE_MB:-1500}"
LOCK="${CI_AGENT_LOCK:-/tmp/sil-ci-heavy.lock}"
LOCK_WAIT="${CI_AGENT_LOCK_WAIT:-1800}"
MIG_DIR="packages/backend/prisma/migrations"
TMP="$(mktemp -d)"
CREATED_LINKS=()

say() { printf '\n==> %s\n' "$*"; }
warn() { printf 'AVISO: %s\n' "$*" >&2; }
bad() { printf 'FALHA: %s\n' "$*" >&2; }
nz() { if [[ $DRY -eq 1 ]]; then echo "[dry-run] $*"; else nice -n 19 "$@"; fi; }

cleanup() {
  for link in "${CREATED_LINKS[@]:-}"; do
    [[ -n "$link" && -L "$link" ]] && rm -f "$link"
  done
  rm -rf "$TMP"
}
trap cleanup EXIT

head_ref_for() {
  if [[ -n "$PR" ]]; then
    local branch
    branch="$(gh pr view "$PR" --json headRefName --jq .headRefName)" || return 1
    git fetch -q origin "$branch" || return 1
    echo "origin/$branch"
  else
    echo HEAD
  fi
}

changed_files() {
  {
    git diff --name-only --diff-filter=ACMR "$BASE_REF"...HEAD 2>/dev/null || true
    git diff --name-only --diff-filter=ACMR HEAD 2>/dev/null || true
  } | sort -u
}

# --- ambiente do worktree ------------------------------------------------------------------------
link_modules() { # link_modules <explicito 0|1>
  [[ "$ROOT" == "$MAIN" ]] && return 0
  local rel target
  for rel in node_modules packages/backend/node_modules packages/frontend/node_modules; do
    target="$MAIN/$rel"
    if [[ ! -e "$ROOT/$rel" && -d "$target" ]]; then
      ln -s "$target" "$ROOT/$rel"
      [[ "${1:-0}" -eq 0 ]] && CREATED_LINKS+=("$ROOT/$rel")
    fi
  done
  if [[ ! -d "$ROOT/packages/backend/generated/prisma" && -x "$ROOT/packages/backend/node_modules/.bin/prisma" ]]; then
    # O client do Prisma e por worktree (ignorado pelo git): o do checkout principal envelhece.
    (cd "$ROOT/packages/backend" && DATABASE_URL=postgresql://x:x@127.0.0.1:1/x nice -n 19 node_modules/.bin/prisma generate >/dev/null 2>&1) \
      || warn "prisma generate falhou neste worktree"
  fi
}

check_ram() {
  local avail
  avail="$(awk '/^MemAvailable:/ {printf "%d", $2/1024}' /proc/meminfo 2>/dev/null || echo 99999)"
  if [[ "${CI_AGENT_FORCE:-0}" != 1 && "$avail" -lt "$MIN_FREE_MB" ]]; then
    bad "so ${avail} MB de RAM livres (minimo ${MIN_FREE_MB}); espere outro processo terminar ou use CI_AGENT_FORCE=1"
    return 3
  fi
}

LOCKED=0
acquire_lock() {
  [[ $DRY -eq 1 || $LOCKED -eq 1 ]] && return 0
  exec 9>"$LOCK"
  if ! flock -n 9; then
    echo "outra etapa pesada esta rodando; aguardando a vez (ate ${LOCK_WAIT}s) em $LOCK ..."
    flock -w "$LOCK_WAIT" 9 || { bad "nao consegui a vez na fila em ${LOCK_WAIT}s"; return 3; }
  fi
  LOCKED=1
}

heavy_prepare() {
  check_ram || return 3
  acquire_lock || return 3
  link_modules 0
}

# --- etapas leves ----------------------------------------------------------------------------------
stage_conflicts() {
  say "conflitos com $BASE_REF$([[ -n "$PR" ]] && echo " (PR #$PR)")"
  local head out rc=0 tree files n
  head="$(head_ref_for)" || { bad "nao consegui resolver a branch"; return 1; }
  git rev-parse --verify -q "$BASE_REF" >/dev/null || { bad "$BASE_REF nao existe (git fetch origin)"; return 1; }
  echo "ahead=$(git rev-list --count "$BASE_REF..$head") behind=$(git rev-list --count "$head..$BASE_REF")"
  local shortstat
  shortstat="$(git diff --shortstat "$BASE_REF"..."$head")"
  if [[ -z "$shortstat" ]]; then
    warn "diferenca real contra $BASE_REF: NENHUMA (o conteudo ja esta na develop: PR obsoleto?)"
  else
    echo "diferenca real (tres pontos):$shortstat"
  fi
  out="$(git merge-tree --write-tree --name-only "$BASE_REF" "$head" 2>&1)" || rc=$?
  if [[ $rc -eq 0 ]]; then echo "sem conflito"; return 0; fi
  tree="$(printf '%s\n' "$out" | head -1)"
  files="$(printf '%s\n' "$out" | sed -n '2,$p' | grep -v '^$' | grep -v '^Auto-merging\|^CONFLICT' | sort -u)"
  n="$(printf '%s\n' "$files" | grep -c .)"
  bad "$n arquivo(s) em conflito:"
  while IFS= read -r f; do
    [[ -z "$f" ]] && continue
    printf '  %s (%s trecho(s))\n' "$f" "$(git show "$tree:$f" 2>/dev/null | grep -c '^<<<<<<<')"
  done <<<"$files"
  return 1
}

stage_migrations() {
  say "migrations contra $BASE_REF"
  local head latest new existing d rc=0
  head="$(head_ref_for)" || { bad "nao consegui resolver a branch"; return 1; }
  latest="$(git ls-tree --name-only "$BASE_REF:$MIG_DIR/" 2>/dev/null | grep -E '^[0-9]{14}_' | sort | tail -1)"
  echo "ultima na develop: ${latest:-nenhuma}"
  existing="$(git diff --name-only --diff-filter=MDR "$BASE_REF"..."$head" -- "$MIG_DIR" | grep -v 'migration_lock.toml' || true)"
  if [[ -n "$existing" ]]; then
    bad "migration que ja existe na develop foi editada, apagada ou renomeada (proibido):"
    printf '  %s\n' $existing
    rc=1
  fi
  new="$(git diff --name-only --diff-filter=A "$BASE_REF"..."$head" -- "$MIG_DIR" | awk -F/ 'NF>=5 {print $5}' | sort -u)"
  if [[ -z "$new" ]]; then echo "nenhuma migration nova"; return $rc; fi
  for d in $new; do
    if [[ -n "$latest" && ! "$d" > "$latest" ]]; then
      bad "$d nao vem DEPOIS de $latest (renomeie com um timestamp posterior)"
      rc=1
    else
      echo "ok: $d vem depois da ultima da develop"
    fi
    local sql
    sql="$(git show "$head:$MIG_DIR/$d/migration.sql" 2>/dev/null || true)"
    [[ -z "$sql" ]] && { bad "$d sem migration.sql"; rc=1; continue; }
    printf '%s\n' "$sql" | grep -nEi 'DROP (TABLE|COLUMN|TYPE)|TRUNCATE|DELETE FROM|SET NOT NULL' | sed "s|^|AVISO: $d: SQL de risco, linha |" >&2 || true
    printf '%s\n' "$sql" | grep -Ei 'ADD COLUMN' | grep -Ei 'NOT NULL' | grep -Eiv 'DEFAULT' | sed "s|^|AVISO: $d: coluna NOT NULL sem DEFAULT: |" >&2 || true
  done
  echo "(nao confere schema.prisma x SQL: isso exige banco; ver docs/CI_AGENTES.md)"
  return $rc
}

stage_pr() {
  say "PR #$PR"
  [[ -n "$PR" ]] || { bad "a etapa pr exige --pr N"; return 2; }
  local json state draft mergeable base body rc=0
  json="$(gh pr view "$PR" --json state,isDraft,mergeable,baseRefName,body,title)" || { bad "gh nao leu o PR #$PR"; return 1; }
  jqr() { node -e 'const j=JSON.parse(process.argv[1]);console.log(String(j[process.argv[2]]))' "$json" "$1"; }
  state="$(jqr state)"; draft="$(jqr isDraft)"; mergeable="$(jqr mergeable)"; base="$(jqr baseRefName)"; body="$(jqr body)"
  echo "$(jqr title)"
  echo "estado=$state rascunho=$draft mergeavel=$mergeable base=$base"
  [[ "$state" == OPEN ]] || { warn "o PR nao esta aberto"; }
  if [[ "$mergeable" == CONFLICTING ]]; then bad "o GitHub diz que ha conflito"; rc=1; fi
  if grep -qiE '\b(closes|fixes|resolves)[[:space:]]+#[0-9]+' <<<"$body"; then
    bad "o corpo usa Closes/Fixes/Resolves: use Refs (na develop o Closes nao fecha a issue)"; rc=1
  fi
  grep -q 'Refs #' <<<"$body" || warn "o corpo nao cita Refs #<issue>"
  grep -qi 'Verificado' <<<"$body" || warn "falta a secao Verificado"
  grep -qiE 'N(ã|a)o verificado' <<<"$body" || warn "falta a secao Nao verificado (diga o que NAO foi testado)"
  grep -q 'Generated with \[Claude Code\]' <<<"$body" || warn "falta o rodape 'Generated with [Claude Code]'"
  return $rc
}

# --- etapas pesadas --------------------------------------------------------------------------------
stage_backend() {
  say "backend: tsc, ESLint e jest dos arquivos alterados"
  local files rel=() f
  files="$(changed_files | grep -E '^packages/backend/src/.*\.ts$' || true)"
  if [[ -z "$files" ]]; then echo "nenhum .ts do backend mudou contra $BASE_REF: pulado"; return 0; fi
  heavy_prepare || return 3
  while IFS= read -r f; do rel+=("${f#packages/backend/}"); done <<<"$files"
  echo "${#rel[@]} arquivo(s)"
  local rc=0
  if (cd packages/backend && nz node_modules/.bin/tsc --noEmit); then
    [[ $DRY -eq 1 ]] || echo "tsc: ok"
  else
    bad "tsc"; rc=1
  fi
  if [[ $DRY -eq 1 ]]; then
    echo "[dry-run] eslint -f json (so arquivos que ainda existem) + jest --findRelatedTests"
    return $rc
  fi
  local existing=() r
  for r in "${rel[@]}"; do [[ -f "packages/backend/$r" ]] && existing+=("$r"); done
  if [[ ${#existing[@]} -gt 0 ]]; then
    (cd packages/backend && nice -n 19 node_modules/.bin/eslint -f json -o "$TMP/eslint.json" "${existing[@]}" >/dev/null 2>&1) || true
    local errs
    errs="$(node -e 'try{const r=require(process.argv[1]);console.log(r.reduce((a,f)=>a+f.errorCount,0))}catch(e){console.log("?")}' "$TMP/eslint.json")"
    echo "ESLint: $errs erro(s) em ${#existing[@]} arquivo(s)"
    if [[ "$errs" != 0 ]]; then
      bad "ESLint"; rc=1
      node -e 'const r=require(process.argv[1]);r.forEach(f=>f.messages.filter(m=>m.severity==2).slice(0,5).forEach(m=>console.log("  "+f.filePath.split("/").slice(-2).join("/")+":"+m.line+" "+m.ruleId+" "+m.message.slice(0,90))))' "$TMP/eslint.json" 2>/dev/null | head -12
    fi
    (cd packages/backend && nice -n 19 node ../../node_modules/jest/bin/jest.js --findRelatedTests --passWithNoTests --maxWorkers=1 "${existing[@]}" 2>&1 | grep -E "^(Tests|Test Suites):|FAIL |✕" ; exit "${PIPESTATUS[0]}") || { bad "jest dos testes relacionados"; rc=1; }
  fi
  return $rc
}

stage_frontend() {
  say "frontend"
  if ! changed_files | grep -q '^packages/frontend/'; then echo "o frontend nao mudou: pulado"; return 0; fi
  heavy_prepare || return 3
  local args=(verify)
  [[ $DRY -eq 1 ]] && args+=(--dry-run)
  bash scripts/ci-frontend.sh "${args[@]}"
}

stage_e2e() {
  say "e2e do AppModule (sem Postgres nem Redis)"
  if [[ $DRY -eq 0 ]] && ! changed_files | grep -q '^packages/backend/'; then echo "o backend nao mudou: pulado"; return 0; fi
  heavy_prepare || return 3
  if [[ $DRY -eq 1 ]]; then echo "[dry-run] jest --config ./test/jest-e2e.json test/app.e2e-spec.ts --forceExit (timeout 240)"; return 0; fi
  local log="$TMP/e2e.log" fails
  (cd packages/backend && env DATABASE_URL=postgresql://x:x@127.0.0.1:1/x JWT_SECRET=ci-agent-jwt-secret-0123456789abcdef REDIS_URL=redis://127.0.0.1:1 \
    nice -n 19 timeout 240 node ../../node_modules/jest/bin/jest.js --config ./test/jest-e2e.json test/app.e2e-spec.ts --forceExit >"$log" 2>&1) || true
  grep -E "✓|✕|^Tests:" "$log" | sed 's/^/  /'
  if ! grep -q "✓.*rota protegida" "$log"; then bad "o app nao subiu (o teste da rota protegida, 401, precisa passar)"; return 1; fi
  fails="$(grep '✕' "$log" | grep -vi '/status' || true)"
  if [[ -n "$fails" ]]; then bad "falhas alem do teste de /status (que precisa de Redis real)"; return 1; fi
  grep -q '✕' "$log" && warn "o teste de /status falhou: esperado sem Redis real"
  return 0
}

stage_full() {
  say "suite completa do backend (~10 min)"
  heavy_prepare || return 3
  if [[ $DRY -eq 1 ]]; then echo "[dry-run] jest --maxWorkers=1 (packages/backend)"; return 0; fi
  local log="$TMP/full.log" rc=0
  (cd packages/backend && nice -n 19 node ../../node_modules/jest/bin/jest.js --maxWorkers=1 >"$log" 2>&1) || rc=$?
  grep -E "^(Tests|Test Suites):|^FAIL " "$log"
  [[ $rc -eq 0 ]] || bad "suite completa (codigo $rc)"
  return $rc
}

# --- despacho ------------------------------------------------------------------------------------------
RESULTS=()
FAILED=0
BLOCKED=0
run() { # run <nome> <funcao>: registra o resultado; o codigo de saida sai no fim
  local rc=0
  "$2" || rc=$?
  case $rc in
    0) RESULTS+=("ok        $1") ;;
    3) RESULTS+=("BLOQUEADA $1 (RAM livre ou fila: espere e rode de novo)"); BLOCKED=1 ;;
    *) RESULTS+=("FALHA     $1"); FAILED=1 ;;
  esac
}

case "$STAGE" in
  conflicts) run conflicts stage_conflicts ;;
  migrations) run migrations stage_migrations ;;
  pr) run pr stage_pr ;;
  backend) run backend stage_backend ;;
  frontend) run frontend stage_frontend ;;
  e2e) run e2e stage_e2e ;;
  full) run full stage_full ;;
  setup) link_modules 1; echo "symlinks criados (remova com: bash scripts/ci-agent.sh teardown, antes de git add)" ;;
  teardown)
    for rel in node_modules packages/backend/node_modules packages/frontend/node_modules; do
      if [[ -L "$ROOT/$rel" ]]; then rm -f "$ROOT/$rel" && echo "removido: $rel"; fi
    done
    ;;
  all)
    run conflicts stage_conflicts
    run migrations stage_migrations
    run backend stage_backend
    run frontend stage_frontend
    run e2e stage_e2e
    if [[ $FULL -eq 1 ]]; then run full stage_full; fi
    ;;
esac

if [[ ${#RESULTS[@]} -gt 0 ]]; then
  printf '\nResumo:\n'
  printf '  %s\n' "${RESULTS[@]}"
fi
# 0 = tudo ok; 1 = alguma etapa falhou; 3 = nada falhou, mas alguma foi bloqueada por RAM ou fila
[[ $FAILED -eq 1 ]] && exit 1
[[ $BLOCKED -eq 1 ]] && exit 3
exit 0
