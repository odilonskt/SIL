#!/bin/bash

# Setup Vercel Deployment Script
# Automatiza a configuração inicial do Vercel

set -e

echo "🚀 Setup Vercel - Assistente de Configuração"
echo "============================================="
echo ""

# Verificar se Vercel CLI está instalado
if ! command -v vercel &> /dev/null; then
    echo "❌ Vercel CLI não encontrado"
    echo "📦 Instalando Vercel CLI..."
    npm install -g vercel
fi

echo "✅ Vercel CLI encontrado"
echo ""

# Fazer login
echo "🔐 Fazendo login no Vercel..."
vercel login

echo ""
echo "🔗 Linking projeto..."
vercel link

# Obter informações do projeto
echo ""
echo "📋 Informações do projeto:"
vercel env pull

echo ""
echo "✅ Setup inicial concluído!"
echo ""
echo "📝 Próximos passos:"
echo "1. Configure as variáveis de ambiente no dashboard Vercel"
echo "2. Adicione os secrets do GitHub:"
echo "   - VERCEL_ORG_ID"
echo "   - VERCEL_PROJECT_ID"
echo "   - VERCEL_TOKEN"
echo "3. Execute: git push origin main"
echo "4. Monitore o deployment em https://vercel.com/dashboard"
echo ""
echo "🎉 Sucesso! Seu projeto está pronto para deploy automático."
