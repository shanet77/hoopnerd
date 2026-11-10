# syntax=docker/dockerfile:1.7
ARG NODE_VERSION=24.22.1

FROM node:${NODE_VERSION}-slim AS base
WORKDIR /app
COPY package.json ./
RUN corepack enable && npm i -g "turbo@$(node -p "require('./package.json').devDependencies.turbo")"

FROM base AS prepare
COPY . .
RUN turbo prune api web @repo/database --docker

FROM base AS builder
COPY --from=prepare /app/out/json/ .
RUN --mount=type=cache,id=hoopnerd-pnpm-store,target=/pnpm/store \
    pnpm config set store-dir /pnpm/store && pnpm install --frozen-lockfile
COPY --from=prepare /app/out/full/ .

ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_API_HOST
ARG NEXT_PUBLIC_UMAMI_WEBSITE_ID
ARG NEXT_PUBLIC_APP_VERSION
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_API_HOST=$NEXT_PUBLIC_API_HOST \
    NEXT_PUBLIC_UMAMI_WEBSITE_ID=$NEXT_PUBLIC_UMAMI_WEBSITE_ID \
    NEXT_PUBLIC_APP_VERSION=$NEXT_PUBLIC_APP_VERSION

RUN --mount=type=cache,id=hoopnerd-turbo-cache,target=/app/.turbo/cache \
    pnpm turbo run build --filter=api... --filter=web... --filter=@repo/database...
RUN --mount=type=cache,id=hoopnerd-pnpm-store,target=/pnpm/store \
    pnpm --filter=api deploy --prod --legacy /out/api \
 && pnpm --filter=@repo/database deploy --prod --legacy /out/seed

FROM node:${NODE_VERSION}-alpine AS api
WORKDIR /app
ARG APP_VERSION
ARG GIT_SHA
ARG BUILD_TIME
ENV APP_VERSION=${APP_VERSION:-unknown} \
    GIT_SHA=${GIT_SHA:-unknown} \
    BUILD_TIME=${BUILD_TIME:-unknown}
RUN addgroup --system --gid 1001 expressjs && adduser --system --uid 1001 expressjs
USER expressjs
COPY --from=builder --chown=expressjs:expressjs /out/api ./
CMD ["node", "dist/index.js"]

FROM node:${NODE_VERSION}-alpine AS seed
WORKDIR /app/packages/database
RUN addgroup --system --gid 1001 seed && adduser --system --uid 1001 seed
USER seed
COPY --from=builder --chown=seed:seed /out/seed ./
CMD ["node", "dist/seed.js"]

FROM node:${NODE_VERSION}-alpine AS node-src

FROM alpine:3.21 AS web
RUN apk add --no-cache libstdc++ libgcc
COPY --from=node-src /usr/local/bin/node /usr/local/bin/node
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs
USER nextjs
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/public ./apps/web/public
CMD node apps/web/server.js
