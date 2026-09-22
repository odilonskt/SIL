#!/bin/bash

# Setup GitHub Secrets Script
# Configura os secrets necessários para CI/CD

set -e

echo "🔐 Configurador de GitHub Secrets"
echo "=================================="
echo ""

# Verificar se GitHub CLI está instalado
if ! command -v gh &> /dev/null; then
    echo "❌ GitHub CLI não encontrado"
    echo "📦 Instale em: https://cli.github.com"
    exit 1
fi

# Variáveis necessárias
SECRETS=(
    "VERCEL_ORG_ID"
    "VERCEL_PROJECT_ID"
    "VERCEL_TOKEN"
    "VERCEL_SCOPE"
)

echo "Você precisa obter os seguintes secrets do Vercel:"
echo ""
echo "1. VERCEL_ORG_ID: Seu ID da Organização (Settings > Organization)"
echo "2. VERCEL_PROJECT_ID: ID do seu projeto (após 'vercel link')"
echo "3. VERCEL_TOKEN: Token pessoal (https://vercel.com/account/tokens)"
echo "4. VERCEL_SCOPE: Seu username ou team name"
echo ""

for secret in "${SECRETS[@]}"; do
    echo -n "Enter $secret: "
    read -r value

    if [ -z "$value" ]; then
        echo "❌ Valor vazio. Pulando $secret"
        continue
    fi

    echo "Configurando $secret..."
    gh secret set "$secret" --body "$value"
    echo "✅ $secret configurado"
done

echo ""
echo "✅ Todos os secrets foram configurados!"
echo ""
echo "🔍 Para verificar os secrets:"
echo "   gh secret list"
echo ""
echo "Para editar um secret:"
echo "   gh secret set SECRET_NAME --body 'new_value'"
