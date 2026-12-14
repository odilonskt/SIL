FROM node:24-alpine AS base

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
FROM node:24-alpine AS production

WORKDIR /app/packages/frontend

# node_modules fica no /app (hoisted), onde o Node o encontra a partir de /app/packages/frontend.
# O pacote do frontend inteiro vai para o WORKDIR: `yarn start` precisa do package.json DELE
# (`next start`), não do da raiz (`nx run-many`), e o next.config.ts lê src/ e messages/ ao subir.
COPY --from=builder --chown=node:node /app/node_modules /app/node_modules
COPY --from=builder --chown=node:node /app/packages/frontend ./

USER node

EXPOSE 3000

ENV NODE_ENV=production
ENV NEXT_PUBLIC_API_URL=http://localhost:3001

CMD ["yarn", "start"]
