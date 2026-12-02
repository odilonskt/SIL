#!/usr/bin/env bash
# Confere a exposição de rede dos compose (issue #26, change harden-compose-network-exposure).
#
#   bash scripts/check-compose-exposure.sh [dev|prod]           # sem argumento: os dois
#   STRICT_PROD=1 bash scripts/check-compose-exposure.sh prod   # backend/frontend publicados passam a FALHAR
#
# dev  (docker-compose.yml): toda porta publicada em 127.0.0.1; DB_PASSWORD e REDIS_PASSWORD obrigatórias; Redis com
#      --requirepass e REDIS_URL com senha.
# prod (docker-compose.prod.yml): postgres e redis sem `ports`; POSTGRES_PASSWORD e REDIS_PASSWORD obrigatórias; só o
#      nginx pode publicar (80 e 443) e nada expõe o 9229. backend/frontend publicados dão AVISO (pendente: grupo 4,
#      depende de TLS no nginx) e só falham com STRICT_PROD=1.
#
# Só lê `docker compose config`: não sobe container nem baixa imagem. As senhas são valores de teste descartáveis
# passados por variável de ambiente (nada vai para arquivo); o `.env` da raiz e o `env_file` do backend são ignorados
# para o resultado não depender da máquina. Saída 0 = passou (AVISO não reprova), 1 = reprovou, 2 = faltou ferramenta.

set -u
cd "$(dirname "$0")/.."

for tool in docker node; do
  command -v "$tool" >/dev/null 2>&1 || { echo "FALHA: '$tool' não encontrado no PATH" >&2; exit 2; }
done
docker compose version >/dev/null 2>&1 || { echo "FALHA: precisa do Docker Compose v2 ('docker compose')" >&2; exit 2; }

PW=teste-descartavel
fail=0
EMPTY_ENV=$(mktemp)
ERR_OUT=$(mktemp)
trap 'rm -f "$EMPTY_ENV" "$ERR_OUT"' EXIT

ok() { echo "  ok    $*"; }
bad() { echo "  FALHA $*"; fail=1; }

# docker compose config hermético: sem `.env` da raiz e sem senhas herdadas do shell; só o que vier em "$@" (VAR=valor).
# `dc <arquivo> VAR=valor... -- <args do config>`
dc() {
  local file=$1
  shift
  local assigns=()
  while [ "$1" != "--" ]; do assigns+=("$1"); shift; done
  shift
  env -u DB_PASSWORD -u REDIS_PASSWORD -u POSTGRES_PASSWORD -u JWT_SECRET "${assigns[@]}" \
    docker compose --env-file "$EMPTY_ENV" -f "$file" --profile '*' config --no-env-resolution "$@"
}

# A variável $2 é obrigatória em $1? Sem ela o `config` precisa falhar citando a variável (as demais vão em "$@").
requires() {
  local file=$1 missing=$2 out
  shift 2
  if out=$(dc "$file" "$@" -- -q 2>&1); then
    bad "$file renderiza sem $missing: falta \${$missing:?mensagem}"
  elif printf '%s' "$out" | grep -q "$missing"; then
    ok "$missing é obrigatória em $file"
  else
    bad "$file falhou sem $missing, mas por outro motivo: $out"
  fi
}

# Nenhuma referência de senha com valor padrão (`${DB_PASSWORD:-x}`): o `:?` de uma referência não cobre as outras, e o
# valor de teste preencheria o default sem ninguém notar. O `:-` vazio do SMTP e o usuário padrão do Postgres ficam de fora.
no_password_defaults() {
  local file=$1 hits
  if hits=$(grep -n -E '\$\{(DB|POSTGRES|REDIS)_PASSWORD:-' "$file"); then
    bad "$file tem senha com valor padrão:"$'\n'"$hits"
  else
    ok "$file sem senha com valor padrão"
  fi
}

# Lê o JSON do `config` na entrada padrão. Argumentos: modo (dev|prod), senha de teste, STRICT_PROD.
JS=$(
  cat <<'EOF'
let raw = '';
process.stdin.on('data', (c) => (raw += c)).on('end', () => {
  const [mode, pw, strict] = process.argv.slice(1);
  const services = JSON.parse(raw).services;
  let fail = 0;
  const say = (tag, msg) => console.log('  ' + tag.padEnd(5) + ' ' + msg);
  const ok = (msg) => say('ok', msg);
  const bad = (msg) => { say('FALHA', msg); fail = 1; };
  const aviso = (msg) => say('AVISO', msg);
  const portsOf = (name) => (services[name] && services[name].ports) || [];
  const envOf = (name) => (services[name] && services[name].environment) || {};
  const label = (p) => (p.published || 'efêmera') + '->' + p.target;

  // Portas publicadas.
  for (const name of Object.keys(services)) {
    const ps = portsOf(name);
    if (mode === 'dev') {
      for (const p of ps) {
        if (p.host_ip === '127.0.0.1') ok(name + ' ' + label(p) + ' só em 127.0.0.1');
        else bad(name + ' ' + label(p) + ' publicada em ' + (p.host_ip || 'todas as interfaces') + ' (use 127.0.0.1:)');
      }
      continue;
    }
    if (ps.some((p) => p.target === 9229 || String(p.published) === '9229')) bad(name + ' expõe o 9229 (debugger só no dev)');
    if (name === 'nginx') {
      const extra = ps.filter((p) => !['80', '443'].includes(String(p.published)));
      if (extra.length) bad('nginx publica além de 80/443: ' + extra.map(label).join(', '));
      else ok('nginx publica só 80 e 443');
    } else if (ps.length === 0) {
      ok(name + ' sem ports');
    } else if ((name === 'backend' || name === 'frontend') && ps.every((p) => p.host_ip === '127.0.0.1')) {
      ok(name + ' só em 127.0.0.1 (o nginx fala pela rede interna)');
    } else if (name === 'backend' || name === 'frontend') {
      const lista = ps.map(label).join(', ');
      if (strict === '1') bad(name + ' publica ' + lista + ' (STRICT_PROD=1: só o nginx pode publicar)');
      else aviso(name + ' publica ' + lista + ': pendente: grupo 4, depende de TLS');
    } else {
      bad(name + ' publica ' + ps.map(label).join(', ') + ' (só o nginx pode publicar porta)');
    }
  }

  // Redis com senha, e a senha obrigatória chegando ao Postgres e às URLs (nenhum valor fixo no meio do caminho).
  if (!services.redis) bad('serviço redis não encontrado');
  else if (/--requirepass/.test(JSON.stringify(services.redis.command || []))) ok('redis inicia com --requirepass');
  else bad('redis sem --requirepass no command');
  if (envOf('backend').REDIS_URL === 'redis://:' + pw + '@redis:6379') ok('REDIS_URL do backend usa REDIS_PASSWORD');
  else bad('REDIS_URL do backend não usa REDIS_PASSWORD (esperado redis://:<senha>@redis:6379)');
  if (envOf('postgres').POSTGRES_PASSWORD === pw) ok('postgres recebe a senha da variável obrigatória');
  else bad('POSTGRES_PASSWORD do postgres não vem da variável obrigatória');
  for (const name of mode === 'dev' ? ['backend'] : ['backend', 'migrate']) {
    if ((envOf(name).DATABASE_URL || '').includes(':' + pw + '@postgres:5432/')) ok('DATABASE_URL de ' + name + ' usa a senha obrigatória');
    else bad('DATABASE_URL de ' + name + ' não usa a senha obrigatória');
  }
  process.exit(fail);
});
EOF
)

# report <arquivo> <dev|prod> VAR=valor...: renderiza o JSON e passa pela verificação em Node.
report() {
  local file=$1 mode=$2 json out rc
  shift 2
  if ! json=$(dc "$file" "$@" -- --format json 2>"$ERR_OUT"); then
    bad "$file não renderiza com as senhas de teste: $(cat "$ERR_OUT")"
    return
  fi
  out=$(printf '%s' "$json" | node -e "$JS" "$mode" "$PW" "${STRICT_PROD:-0}")
  rc=$?
  printf '%s\n' "$out"
  [ "$rc" -eq 0 ] || fail=1
}

check_dev() {
  echo "== dev: docker-compose.yml"
  report docker-compose.yml dev DB_PASSWORD="$PW" REDIS_PASSWORD="$PW"
  no_password_defaults docker-compose.yml
  requires docker-compose.yml DB_PASSWORD REDIS_PASSWORD="$PW"
  requires docker-compose.yml REDIS_PASSWORD DB_PASSWORD="$PW"
}

check_prod() {
  echo "== prod: docker-compose.prod.yml"
  report docker-compose.prod.yml prod POSTGRES_PASSWORD="$PW" REDIS_PASSWORD="$PW" JWT_SECRET=0123456789abcdef
  no_password_defaults docker-compose.prod.yml
  requires docker-compose.prod.yml POSTGRES_PASSWORD REDIS_PASSWORD="$PW" JWT_SECRET=0123456789abcdef
  requires docker-compose.prod.yml REDIS_PASSWORD POSTGRES_PASSWORD="$PW" JWT_SECRET=0123456789abcdef
}

case "${1:-all}" in
  dev) check_dev ;;
  prod) check_prod ;;
  all) check_dev; check_prod ;;
  *) echo "Uso: bash scripts/check-compose-exposure.sh [dev|prod]" >&2; exit 2 ;;
esac

if [ "$fail" -ne 0 ]; then
  echo "RESULTADO: FALHOU"
  exit 1
fi
echo "RESULTADO: passou (AVISO acima = pendência conhecida, não reprova)"
