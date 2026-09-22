#!/bin/bash

echo "🔍 Checking deployment status..."
echo "=================================="

# Check if Vercel CLI is available
if ! command -v vercel &> /dev/null; then
    echo "❌ Vercel CLI not installed"
    exit 1
fi

# Get latest deployment
echo "📋 Latest deployments:"
vercel ls --max=5

# Get health status
echo ""
echo "🏥 Checking health endpoints..."

# Frontend
FRONTEND_URL=$(vercel env pull NEXT_PUBLIC_APP_URL 2>/dev/null | grep -oP '(?<=NEXT_PUBLIC_APP_URL=).+' || echo "http://localhost:3000")
if [ ! -z "$FRONTEND_URL" ]; then
    echo "Checking: $FRONTEND_URL"
    if curl -s -f "$FRONTEND_URL" > /dev/null 2>&1; then
        echo "✅ Frontend is UP"
    else
        echo "❌ Frontend is DOWN"
    fi
fi

# API
API_URL=$(vercel env pull NEXT_PUBLIC_API_URL 2>/dev/null | grep -oP '(?<=NEXT_PUBLIC_API_URL=).+' || echo "http://localhost:3001")
if [ ! -z "$API_URL" ]; then
    echo "Checking: $API_URL/health"
    if curl -s -f "$API_URL/health" > /dev/null 2>&1; then
        echo "✅ Backend API is UP"
    else
        echo "❌ Backend API is DOWN"
    fi
fi

echo ""
echo "📊 View full deployment info:"
echo "   https://vercel.com/dashboard"
