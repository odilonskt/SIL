FROM node:24-alpine AS base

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
FROM node:24-alpine AS production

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

# O RDS assina com a CA da AWS, que nao vem no Node: sem isso o pg recusa a conexao ("self-signed certificate in
# certificate chain") e /api/v1/status fica 503 com database down. NODE_EXTRA_CA_CERTS mantem a validacao ligada.
# Fontes do PNG do canvas (BR-CANV-013, só OFL): a imagem alpine não traz nenhuma, e sem fonte o texto some do
# desenho. Inter (OFL, família "Inter Variable") é a do editor; Liberation Sans (OFL) é o fallback das outras famílias.
RUN apk add --no-cache font-inter font-liberation

RUN wget -qO /etc/ssl/certs/rds-global-bundle.pem https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem \
    && test -s /etc/ssl/certs/rds-global-bundle.pem
ENV NODE_EXTRA_CA_CERTS=/etc/ssl/certs/rds-global-bundle.pem

# Sem root no container (#31): o código fica do root, só leitura para o app; só uploads/ (avatares) é do `node`.
# Volume nomeado novo herda esse dono na primeira montagem; volume ou disco já criado como root precisa de
# `chown -R 1000:1000` uma vez (EFS na AWS: access point com uid/gid 1000).
RUN mkdir -p uploads/avatars storage/canvas-uploads && chown -R node:node uploads storage
USER node

EXPOSE 3001

CMD ["node", "dist/src/main.js"]
