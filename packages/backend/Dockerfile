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
# prisma.config.ts: `npx prisma migrate deploy` reads the schema/DATABASE_URL through it.
COPY --from=builder /app/packages/backend/prisma.config.ts packages/backend/
COPY --from=builder /app/packages/backend/node_modules packages/backend/node_modules

WORKDIR /app/packages/backend

EXPOSE 3001

CMD ["node", "dist/main.js"]
