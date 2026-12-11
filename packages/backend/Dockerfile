FROM node:22-alpine AS base

WORKDIR /app

# Development stage
FROM base AS development

ENV TZ=UTC

RUN apk add --no-cache curl

COPY . .

RUN yarn install

EXPOSE 3001

CMD ["yarn", "dev"]

# Build stage
FROM base AS builder

COPY . .

RUN yarn install --frozen-lockfile && \
    cd packages/backend && \
    DATABASE_URL=postgresql://build:build@localhost:5432/build yarn prisma:generate && \
    yarn build

# Production stage
FROM node:22-alpine AS production

WORKDIR /app

ENV TZ=UTC

# Everything comes from the builder: the build context has no dist/, generated/ or Linux node_modules.
COPY --from=builder /app/package.json /app/yarn.lock ./
COPY --from=builder /app/node_modules node_modules
COPY --from=builder /app/packages/backend/package.json packages/backend/
COPY --from=builder /app/packages/backend/dist packages/backend/dist
COPY --from=builder /app/packages/backend/generated packages/backend/generated
COPY --from=builder /app/packages/backend/prisma packages/backend/prisma
# Prisma 7 le a URL do banco do prisma.config.ts: sem ele o servico `migrate` (prisma migrate deploy) falha com
# "The datasource.url property is required" e o backend, que espera por ele, nunca sobe.
COPY --from=builder /app/packages/backend/prisma.config.ts packages/backend/
COPY --from=builder /app/packages/backend/node_modules packages/backend/node_modules

WORKDIR /app/packages/backend

# Sem root no container (#31): o código fica do root, só leitura para o app; só uploads/ (avatares) é do `node`.
# Volume nomeado novo herda esse dono na primeira montagem; volume ou disco já criado como root precisa de
# `chown -R 1000:1000` uma vez (EFS na AWS: access point com uid/gid 1000).
RUN mkdir -p uploads/avatars storage/canvas-uploads && chown -R node:node uploads storage
USER node

EXPOSE 3001

CMD ["node", "dist/main.js"]
