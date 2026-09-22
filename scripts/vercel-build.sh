#!/bin/bash
set -e

echo "🏗️  Building for Vercel..."
echo "================================"

# Install dependencies
echo "📦 Installing dependencies..."
yarn install --frozen-lockfile

# Type checking
echo "🔍 Type checking..."
yarn type-check

# Build frontend
echo "🏗️  Building frontend..."
cd packages/frontend
yarn build
cd ../..

echo "✅ Build complete!"
echo "Ready for deployment to Vercel"
