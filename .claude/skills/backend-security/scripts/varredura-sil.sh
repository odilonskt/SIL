#!/usr/bin/env bash
# Varredura das regras de segurança específicas do SIL (complementa nestjs-seguranca-solid/scripts/varredura.sh,
# que já cobre ownership, SQL cru, log, segredo hardcoded e comparação com ===).
# Lista CANDIDATOS para leitura manual: hit não é prova. Detalhe de cada BR em checklist.md.
# Uso (na raiz do repo): bash .claude/skills/backend-security/scripts/varredura-sil.sh [escopo...]
# escopo: um ou mais diretórios/arquivos; padrão packages/backend/src. Rode no escopo do diff, não no repo inteiro.
set -u
[ $# -eq 0 ] && set -- packages/backend/src
for s in "$@"; do [ -e "$s" ] || { echo "Escopo não encontrado: $s"; exit 1; }; done
SCOPES=("$@")
SCOPE="$*"

G() { grep -rnE --include='*.ts' --exclude='*.spec.ts' --exclude='*.e2e-spec.ts' --exclude='*test-utils*' \
  --exclude-dir=node_modules --exclude-dir=dist --exclude-dir=generated -e "$1" -- "${SCOPES[@]}" 2>/dev/null; }
TOTAL=0
sec() {
  local title="$1" out="$2" n
  [ -z "$out" ] && return
  n=$(printf '%s\n' "$out" | wc -l | tr -d ' ')
  TOTAL=$((TOTAL + n))
  printf '\n=== %s (%s) ===\n%s\n' "$title" "$n" "$out"
}

echo "Varredura SIL em: $SCOPE"

sec "BR-SEC-016: fetch( cru (usar fetchWithTimeout/safeFetch)" \
  "$(G '(^|[^A-Za-z_.])fetch\(' | grep -v 'shared/http/fetch-with-timeout.ts')"

sec "BR-CHAN-003: URL de credencial/DTO indo para a rede (conferir bloqueio de IP interno, não só isHttpUrl)" \
  "$(G '(safeFetch|fetchWithTimeout|fetch)\([^)]*(webhookUrl|baseUrl|imageUrl|serverUrl|instanceUrl|endpoint)')"

sec "CLAUDE.md: Plan/Subscription consultado fora do PlanAccessService" \
  "$(G '\.(plan|subscription)\.(find|count|aggregate|update|upsert|create|delete)' \
     | grep -vE 'shared/plan-access/|modules/payments/|prisma/seed')"

sec "BR-USER-003 / BR-CHAN-004: relação larga ou credencial no select/include (conferir se sai na resposta)" \
  "$(G '(affiliateLinks|connection|connections|credential|socialConnection): true')"

sec "BR-PAY-005: escrita em WebhookEvent (conferir: processado só em estado terminal)" \
  "$(G 'webhookEvent\.(create|upsert|update|updateMany)')"

sec "packages/backend/CLAUDE.md: @SkipThrottle com um nome só (ok só se o outro vem com @Throttle, como em /public-api)" \
  "$(G '^[[:space:]]*@SkipThrottle\(' | grep -vE "default.*api-key|api-key.*default")"

sec "BR-AUTH-001: @Public() (cada um precisa de motivo e de limite próprio)" \
  "$(G '@Public\(\)')"

sec "BR-PUB-002 / BR-CAMP-020: job enfileirado (conferir jobId determinístico, nunca nulo)" \
  "$(G '\.(add|addBulk)\(' | grep -iE 'queue|jobId')"

printf '\nTotal de candidatos: %s\n' "$TOTAL"
[ "$TOTAL" -gt 50 ] && echo "Mais de 50 hits: é heurística, não prova. Reduza o escopo ao diff e priorize pelo checklist."
exit 0
