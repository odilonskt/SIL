#!/usr/bin/env bash
# Varredura de semântica HTTP e transporte do SIL. Lista CANDIDATOS para leitura manual: hit não é prova.
# Detalhe de cada item em checklist.md. Timeout, SSRF e ownership ficam em backend-security/scripts/varredura-sil.sh.
# Uso (na raiz do repo): bash .claude/skills/http-status-audit/scripts/varredura-http.sh [caminho...]
# caminho: diretório/arquivo .ts e/ou nginx*.conf; padrão packages/backend/src + nginx*.conf. Rode no escopo do diff.
set -u
[ $# -eq 0 ] && set -- packages/backend/src nginx*.conf
CODE=(); CONF=()
for s in "$@"; do
  [ -e "$s" ] || { echo "Escopo não encontrado: $s"; exit 1; }
  case "$s" in *.conf) CONF+=("$s") ;; *) CODE+=("$s") ;; esac
done

G() { [ ${#CODE[@]} -eq 0 ] && return; grep -rnE --include='*.ts' --include='*.tsx' --exclude='*.spec.ts' \
  --exclude='*.test.ts' --exclude='*.test.tsx' --exclude-dir=node_modules --exclude-dir=dist --exclude-dir=generated \
  -e "$1" -- "${CODE[@]}" 2>/dev/null; }
TOTAL=0
sec() {
  local title="$1" out="$2" n
  [ -z "$out" ] && return
  n=$(printf '%s\n' "$out" | wc -l | tr -d ' ')
  TOTAL=$((TOTAL + n))
  printf '\n=== %s (%s) ===\n%s\n' "$title" "$n" "$out"
}

echo "Varredura HTTP em: $*"

sec "BR-SEC-015: exceção com message/stack de erro no corpo" \
  "$(G 'Exception\([^)]*(error|err|e)\.(message|stack)')"
sec "BR-SEC-015: catch relançando como 500 (conferir se o erro é previsível)" \
  "$(G 'new InternalServerErrorException')"
sec "BR-USER-002: ForbiddenException em service (conferir: recurso de outro usuário pede 404)" \
  "$(G 'ForbiddenException\(' | grep -E '\.service\.ts:')"
sec "BR-LINK-002: redirect (conferir código explícito e destino vindo do banco)" \
  "$(G '(res\.redirect|redirect)\(|@Redirect\(' | grep -v 'import ')"
sec "BR-AUTH-002: cookie emitido (conferir httpOnly, secure em produção e sameSite)" \
  "$(G '\.cookie\(')"
sec "BR-SEC-012: CORS aberto" \
  "$(G "origin: *('\*'|true)")"
for f in "${CONF[@]}"; do
  # Staging é HTTP-only de propósito (add-staging-homologation-environment, D5): sem 443, não há TLS a conferir.
  grep -qE '^[[:space:]]*listen[^;#]*443' "$f" || { echo "($f sem listen 443: HTTP-only, TLS não conferido)"; continue; }
  miss=""
  grep -qE '^[[:space:]]*ssl_protocols[[:space:]]+TLSv1\.2[[:space:]]+TLSv1\.3' "$f" || miss+=$'\n'"falta ssl_protocols TLSv1.2 TLSv1.3 ativo"
  grep -qE '^[[:space:]]*ssl_certificate[[:space:]]' "$f" || miss+=$'\n'"falta ssl_certificate ativo"
  grep -qE '^[[:space:]]*ssl_session_tickets[[:space:]]+off' "$f" || miss+=$'\n'"falta ssl_session_tickets off"
  grep -qE '^[[:space:]]*server_tokens[[:space:]]+off' "$f" || miss+=$'\n'"falta server_tokens off"
  grep -qE '^[[:space:]]*add_header[[:space:]]+Strict-Transport-Security' "$f" || miss+=$'\n'"falta Strict-Transport-Security"
  grep -qE '^[[:space:]]*return[[:space:]]+301[[:space:]]+https' "$f" || miss+=$'\n'"falta redirect 301 para https"
  px=$(grep -cE '^[[:space:]]*proxy_pass[[:space:]]' "$f"); fp=$(grep -cE '^[[:space:]]*proxy_set_header[[:space:]]+X-Forwarded-Proto' "$f")
  [ "$px" -gt "$fp" ] && miss+=$'\n'"proxy_pass em $px locations, X-Forwarded-Proto em $fp"
  sec "nginx/TLS ($f, change harden-containers-and-nginx)" "${miss#$'\n'}"
done

printf '\nTotal de candidatos: %s\n' "$TOTAL"
[ "$TOTAL" -gt 50 ] && echo "Mais de 50 hits: é heurística, não prova. Reduza o escopo ao diff e priorize pelo checklist."
exit 0
