FROM node:20-alpine AS base

WORKDIR /app

# Development stage
FROM base AS development

COPY . .

RUN npm install -g yarn && yarn install

EXPOSE 3000

ENV NEXT_PUBLIC_API_URL=http://localhost:3001

CMD ["yarn", "dev"]

# Build stage
FROM base AS builder

COPY . .

RUN npm install -g yarn && \
    yarn install && \
    cd packages/frontend && \
    yarn build

# Production stage
FROM node:20-alpine AS production

WORKDIR /app/packages/frontend

RUN npm install -g yarn

COPY --from=builder /app/package.json /app/yarn.lock ./
COPY --from=builder /app/packages/frontend/.next packages/frontend/.next
COPY --from=builder /app/packages/frontend/public packages/frontend/public
COPY --from=builder /app/packages/frontend/package.json packages/frontend/
COPY --from=builder /app/node_modules node_modules

EXPOSE 3000

ENV NODE_ENV=production
ENV NEXT_PUBLIC_API_URL=http://localhost:3001

CMD ["yarn", "start"]
