FROM node:22-alpine AS base

WORKDIR /app

# Development stage
FROM base AS development

COPY . .

RUN yarn install

EXPOSE 3000

ENV NEXT_PUBLIC_API_URL=http://localhost:3001

CMD ["yarn", "dev"]

# Build stage
FROM base AS builder

# NEXT_PUBLIC_* vars are inlined into the client bundle at build time, so they must be declared
# as ARG and re-exported as ENV here; passing them only as `build.args` in compose is discarded
# otherwise and the bundle falls back to packages/frontend/src/lib/api.ts's default.
ARG NEXT_PUBLIC_API_URL=http://localhost:3001
ARG NEXT_PUBLIC_ENV=production
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
ENV NEXT_PUBLIC_ENV=${NEXT_PUBLIC_ENV}

COPY . .

RUN yarn install --frozen-lockfile && \
    cd packages/frontend && \
    yarn build

# Production stage: roda como `node` (uid 1000), nunca root; .next fica gravável para o cache de imagens do Next.
FROM node:22-alpine AS production

WORKDIR /app/packages/frontend

COPY --from=builder --chown=node:node /app/package.json /app/yarn.lock ./
COPY --from=builder --chown=node:node /app/packages/frontend/.next packages/frontend/.next
COPY --from=builder --chown=node:node /app/packages/frontend/public packages/frontend/public
COPY --from=builder --chown=node:node /app/packages/frontend/package.json packages/frontend/
COPY --from=builder --chown=node:node /app/node_modules node_modules

USER node

EXPOSE 3000

ENV NODE_ENV=production
ENV NEXT_PUBLIC_API_URL=http://localhost:3001

CMD ["yarn", "start"]
