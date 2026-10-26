#!/usr/bin/env bash
# Varredura de padrões de risco em backend NestJS + Prisma.
# Lista CANDIDATOS para revisão manual — não é veredito. Veja references/analise-falhas.md.
# Uso: bash varredura.sh [diretorio_src] [caminho_schema.prisma]
set -u
SRC="${1:-src}"
SCHEMA="${2:-}"
if [ -z "$SCHEMA" ]; then
  SCHEMA="$(find "$SRC/.." "$SRC" -maxdepth 3 -name schema.prisma 2>/dev/null | head -1)"
fi

if [ ! -d "$SRC" ]; then echo "Diretório não encontrado: $SRC"; exit 1; fi

G() { grep -rnE --include='*.ts' --exclude='*.spec.ts' --exclude='*.e2e-spec.ts' --exclude-dir=node_modules --exclude-dir=dist "$@" "$SRC" 2>/dev/null; }
TOTAL=0
sec() {
  local title="$1"; shift
  local out; out="$("$@")"
  if [ -n "$out" ]; then
    local n; n=$(printf '%s\n' "$out" | wc -l | tr -d ' ')
    TOTAL=$((TOTAL + n))
    printf '\n=== %s (%s) ===\n%s\n' "$title" "$n" "$out"
  fi
}

echo "Varredura em: $SRC"
[ -n "$SCHEMA" ] && echo "Schema: $SCHEMA"

# --- Ownership / escopo
sec "OWNERSHIP: findUnique/findFirst/update/delete só por id (conferir se tem userId)" \
  G '\.(findUnique|findUniqueOrThrow|findFirst|findFirstOrThrow|update|delete)\(\{\s*where:\s*\{\s*id\s*[,}]'
sec "OWNERSHIP: where usando só params/dto id (conferir escopo)" \
  G 'where:\s*\{\s*id:\s*(dto|body|params|query)\.'

# --- Escrita destrutiva
sec "ESCRITA: deleteMany/updateMany sem where ou com where vazio" \
  G '\.(deleteMany|updateMany)\(\s*(\)|\{\s*\}\s*\)|\{\s*data)'
sec "ESCRITA: todos os deleteMany/updateMany/upsert (conferir id + escopo + count)" \
  G '\.(deleteMany|updateMany|upsert)\('
sec "ESCRITA: resultado de escrita em lote ignorado (sem checar count)" \
  G '^\s*await\s+[a-zA-Z_.]+\.(deleteMany|updateMany)\('

# --- Raw SQL
sec "SQL: raw unsafe / Prisma.raw (possível injection)" \
  G '\$(queryRawUnsafe|executeRawUnsafe)|Prisma\.raw\('
sec "SQL: raw com template (conferir WHERE e escopo)" \
  G '\$(queryRaw|executeRaw)`'

# --- Entrada / validação
sec "ENTRADA: body/query sem DTO (any / Record)" \
  G '@(Body|Query)\([^)]*\)\s*\w+\s*:\s*(any|Record<|object\b|\{)'
sec "ENTRADA: @Param id sem pipe de validação" \
  G "@Param\('id'\)\s*\w+"
sec "ENTRADA: ValidationPipe local (preferir global)" \
  G 'new ValidationPipe\('

# --- IDs / regras vindas do cliente
sec "CLIENTE: userId/tenantId/role vindo de dto/body/query/params" \
  G '(dto|body|query|params|input)\.(userId|tenantId|ownerId|role|planCode|planId)\b'
sec "CLIENTE: DTO declarando campos que o cliente não deveria controlar" \
  G '^\s*(userId|tenantId|ownerId|role|price|total|planCode|planId|status|statusCode)[!?]?\s*:' 
sec "CLIENTE: filtros/ordenação repassados crus ao Prisma" \
  G '(where|orderBy|include|select):\s*(dto|query|body|filters?|params)\b|\.\.\.(dto|query|body|filters?)\b'

# --- Leitura sem limite
sec "LEITURA: findMany (conferir take/paginação e escopo)" \
  G '\.findMany\('

# --- Rotas e auth
sec "AUTH: rotas @Public() (justificar cada uma)" \
  G '@Public\(\)'
sec "AUTH: checagem de role manual no handler (preferir @Roles + guard)" \
  G "\.role\s*(!==|===|!=|==)\s*['\"]"

# --- Segredos / config
sec "CONFIG: process.env fora de módulo de config" \
  bash -c "grep -rnE --include='*.ts' --exclude-dir=node_modules --exclude-dir=dist 'process\.env\.' '$SRC' 2>/dev/null | grep -vE '/config/|env\.(schema|validation)'"
sec "SEGREDO: possível secret hardcoded" \
  G "(secret|password|apiKey|api_key|token)\s*[:=]\s*['\"][^'\"]{6,}['\"]"

# --- Cripto
sec "CRIPTO: algoritmo sem autenticação / fraco" \
  G "aes-[0-9]+-(cbc|ecb)|createHash\(['\"](md5|sha1)['\"]\)"
sec "CRIPTO: comparação de segredo com === (usar timingSafeEqual)" \
  G '(signature|hmac|token|secret|digest)\w*\s*(===|!==)'

# --- Logs
sec "LOG: console.log / possíveis dados sensíveis em log" \
  G 'console\.(log|error|warn)\(|logger\.\w+\(.*(password|token|secret|cpf|authorization)'

# --- Jobs
sec "JOBS: processors (conferir idempotência + revalidação)" \
  G '@Processor\(|extends WorkerHost|new Worker\('
sec "JOBS: @Cron (roda em todas as instâncias — conferir lock)" \
  G '@Cron\('

# --- Enums
sec "ENUM: @IsEnum / enum TS (avaliar tabela de domínio)" \
  G '@IsEnum\(|^\s*export\s+enum\s+'
if [ -n "$SCHEMA" ] && [ -f "$SCHEMA" ]; then
  sec "ENUM: enums no schema.prisma (avaliar tabela de domínio)" grep -nE '^\s*enum\s+\w+' "$SCHEMA"
  sec "SCHEMA: onDelete Cascade (conferir impacto)" grep -nE 'onDelete:\s*Cascade' "$SCHEMA"
fi

# --- Tipagem
sec "TIPAGEM: any explícito (: any, as any, <any>, any[])" \
  G ':\s*any\b|\bas\s+any\b|<any>|<any,|\bany\[\]|Record<string,\s*any>'
sec "TIPAGEM: supressões (@ts-ignore, @ts-nocheck, eslint-disable de any/unsafe)" \
  G '@ts-ignore|@ts-nocheck|eslint-disable.*(no-explicit-any|no-unsafe)'
sec "TIPAGEM: catch sem unknown / JSON.parse sem validação" \
  G 'catch\s*\(\s*\w+\s*:\s*any|JSON\.parse\('

# --- Testes
missing_specs() {
  find "$SRC" -type f \( -name '*.service.ts' -o -name '*.policy.ts' -o -name '*.guard.ts' -o -name '*.repository.ts' -o -name '*.processor.ts' -o -name '*.filter.ts' -o -name '*.extension.ts' \) \
    -not -path '*/node_modules/*' -not -path '*/dist/*' 2>/dev/null | while read -r f; do
      [ -f "${f%.ts}.spec.ts" ] || b="${f##*/}"; echo "$f (falta ${b%.ts}.spec.ts)"
    done
}
sec "TESTES: arquivos críticos sem .spec.ts ao lado" missing_specs
sec "TESTES: mocks/fixtures com any nos specs" \
  bash -c "grep -rnE --include='*.spec.ts' --include='*.e2e-spec.ts' --exclude-dir=node_modules 'as any|: any\b|jest\.fn<any' '$SRC' '$SRC/../test' 2>/dev/null"

# --- Dados sensíveis
if [ -n "$SCHEMA" ] && [ -f "$SCHEMA" ]; then
  sensitive_plain() {
    grep -nE '^\s+[a-zA-Z]*(cpf|cnpj|rg|email|phone|telefone|celular|password|senha|token|secret|apiKey|pix|bank|conta|agencia|cardNumber|birth|nascimento|address|endereco)[a-zA-Z]*\s+String' "$SCHEMA" -i \
      | grep -viE '(Encrypted|Hash|Prefix|ExpiresAt|Verified|At)\s+String|^\s*//'
  }
  sec "SENSÍVEL: campos com nome sensível sem sufixo Encrypted/Hash no schema" sensitive_plain
fi
sec "SENSÍVEL: dados sensíveis possivelmente em payload de job/cache/log" \
  G '(queue\.add|\.set\(|logger\.\w+)\(.*(cpf|email|phone|accessToken|refreshToken|password)'
sec "SENSÍVEL: select/retorno incluindo colunas cifradas ou hash (conferir se é necessário)" \
  G '(Encrypted|passwordHash|keyHash)\s*:\s*true'

# --- Documentação (Swagger)
swagger_gaps() {
  find "$SRC" -name '*.controller.ts' -not -path '*/node_modules/*' 2>/dev/null | while read -r f; do
    routes=$(grep -cE '@(Get|Post|Put|Patch|Delete)\(' "$f")
    ops=$(grep -cE '@ApiOperation\(' "$f")
    grep -qE '@ApiTags\(' "$f" || echo "$f: sem @ApiTags"
    [ "$routes" -gt "$ops" ] && echo "$f: $routes rotas, $ops @ApiOperation"
  done
}
sec "DOCS: controllers com rotas sem Swagger completo" swagger_gaps
sec "DOCS: Swagger configurado (conferir se está desligado/protegido em produção)" \
  G 'SwaggerModule\.setup\('

# --- Documentação (projeto)
docs_gaps() {
  root="$SRC/.."
  for d in "$root/docs" "$root/../docs" "$root/../../docs"; do [ -d "$d" ] && DOCS="$d" && break; done
  if [ -z "${DOCS:-}" ]; then echo "pasta docs/ não encontrada"; return; fi
  [ -f "$DOCS/data-classification.md" ] || echo "$DOCS/data-classification.md ausente"
  [ -f "$DOCS/architecture.md" ] || echo "$DOCS/architecture.md ausente"
  find "$SRC" -name '*.module.ts' -not -path '*/node_modules/*' 2>/dev/null | while read -r m; do
    name=$(basename "$m" .module.ts)
    case "$name" in app|prisma|config|common|database|shared) continue;; esac
    [ -f "$DOCS/modules/$name.md" ] || echo "módulo '$name' sem $DOCS/modules/$name.md"
  done
}
sec "DOCS: documentação do projeto ausente" docs_gaps

# --- DDD / camadas
layer_violations() {
  find "$SRC" -type d -name domain -not -path '*/node_modules/*' 2>/dev/null | while read -r d; do
    grep -rnE --include='*.ts' "from ['\"](@nestjs/|@prisma/client|bullmq|class-validator|class-transformer|express)|from ['\"][^'\"]*/(infrastructure|application|presentation)/" "$d" 2>/dev/null | sed 's/^/[domain] /'
  done
  find "$SRC" -type d -name application -not -path '*/node_modules/*' 2>/dev/null | while read -r d; do
    grep -rnE --include='*.ts' "from ['\"](@prisma/client|bullmq|express)|from ['\"][^'\"]*/(infrastructure|presentation)/|PrismaService" "$d" 2>/dev/null | sed 's/^/[application] /'
  done
}
sec "DDD: violação da regra de dependência entre camadas" layer_violations
cross_context() {
  find "$SRC" -path '*/modules/*' -name '*.ts' -not -path '*/node_modules/*' 2>/dev/null | while read -r f; do
    ctx=$(printf '%s' "$f" | sed -E 's#.*/modules/([^/]+)/.*#\1#')
    grep -nE "from ['\"][^'\"]*/(domain|infrastructure)/" "$f" 2>/dev/null | while IFS= read -r line; do
      target=$(printf '%s' "$line" | sed -E "s#.*from ['\"]([^'\"]*)/(domain|infrastructure)/.*#\1#" | awk -F/ '{print $NF}')
      case "$target" in ""|"."|".."|"$ctx") ;; *) echo "$f:$line  (contexto '$ctx' → '$target')";; esac
    done
  done
}
sec "DDD: import de domain/infrastructure de outro contexto (usar index.ts ou eventos)" cross_context
domain_setters() {
  find "$SRC" -type d -name domain -not -path '*/node_modules/*' 2>/dev/null | while read -r d; do
    grep -rnE --include='*.ts' '(^|[{;[:space:]])(public[[:space:]]+)?set[[:space:]]+[A-Za-z_]+\(' "$d" 2>/dev/null | grep -vE '(private|protected)[[:space:]]+set' 
  done
}
sec "DDD: setters públicos em domínio (modelo anêmico?)" domain_setters
sec "DDD: publicação de evento/fila fora de outbox após save (conferir atomicidade)" \
  G '(save|create|update)\(.*\);\s*(await\s+)?this\.\w*(queue|Queue)\.add'

printf '\nTotal de candidatos: %s\n' "$TOTAL"
echo "Revise cada um com o método de references/analise-falhas.md (fonte → caminho → efeito)."
