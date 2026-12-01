#!/usr/bin/env bash
# Scanner de segurança local, um comando só: `yarn scan:security`.
#   1. segredos (chaves, tokens, senhas) em TODO o histórico do git, com gitleaks via Docker;
#   2. dependências de produção com vulnerabilidade alta ou crítica (scripts/deps-audit.js --strict).
# Sai 1 se achar algo. O gitleaks mostra o arquivo, o commit e a regra, nunca o valor (--redact).
# Não lê .env: ele não está no git, então não entra no histórico.
set -uo pipefail
cd "$(dirname "$0")/.."

fail=0

echo "== Segredos no histórico do git (gitleaks)"
if command -v docker >/dev/null 2>&1; then
  # MSYS_NO_PATHCONV e pwd -W: o Git Bash no Windows converte o caminho do volume sem isso.
  # safe.directory: o repositório montado tem outro dono dentro do contêiner e o git recusaria o log.
  MSYS_NO_PATHCONV=1 docker run --rm \
    -v "$(pwd -W 2>/dev/null || pwd):/repo" \
    -e GIT_CONFIG_COUNT=1 -e GIT_CONFIG_KEY_0=safe.directory -e GIT_CONFIG_VALUE_0=/repo \
    zricethezav/gitleaks:v8.21.2 git /repo --redact --no-banner --exit-code 1 || fail=1
else
  echo "docker não encontrado: o scanner de segredos não rodou (instale o Docker ou rode o gitleaks direto)."
  fail=1
fi

echo
echo "== Dependências de produção"
node scripts/deps-audit.js --strict || fail=1

echo
if [ "$fail" -eq 0 ]; then echo "scan:security OK"; else echo "scan:security achou problemas (veja acima)"; fi
exit "$fail"
