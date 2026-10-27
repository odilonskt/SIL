FROM node:22-alpine AS base

WORKDIR /app

# Development stage
FROM base AS development

RUN apk add --no-cache curl

COPY . .

RUN yarn install

EXPOSE 3001

CMD ["yarn", "dev"]

# Build stage
FROM base AS builder

COPY . .

RUN yarn install && \
    cd packages/backend && \
    yarn build

# Production stage
FROM node:22-alpine AS production

WORKDIR /app

COPY package.json yarn.lock ./
COPY packages/backend/package.json packages/backend/
COPY packages/backend/dist packages/backend/dist
COPY packages/backend/prisma packages/backend/prisma
COPY node_modules node_modules
COPY packages/backend/node_modules packages/backend/node_modules

WORKDIR /app/packages/backend

EXPOSE 3001

CMD ["node", "dist/main.js"]
