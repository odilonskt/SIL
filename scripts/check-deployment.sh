#!/bin/bash

# Verifica se frontend e backend respondem. URLs por variável de ambiente:
#   FRONTEND_URL=https://app.example.com API_URL=https://api.example.com ./scripts/check-deployment.sh
FRONTEND_URL="${FRONTEND_URL:-http://localhost:3000}"
API_URL="${API_URL:-http://localhost:3001}"
status=0

echo "🔍 Checking deployment status..."
echo "=================================="

check() {
    echo "Checking: $2"
    if curl -s -f "$2" > /dev/null 2>&1; then
        echo "✅ $1 is UP"
    else
        echo "❌ $1 is DOWN"
        status=1
    fi
}

check "Frontend" "$FRONTEND_URL"
check "Backend API" "$API_URL/api/v1/status"

exit $status
