# syntax=docker/dockerfile:1.7
#
# Blog Odya — VPS uchun Docker image (Vercel'dan chiqish, docs/runbooks/vps.md).
#
# Targetlar:
#   runner (default) — Next.js `standalone` server (`apps/web/server.js`), faqat runtime kerak narsalar.
#   tools            — to'liq workspace + devDependencies: `pnpm migrate`, `seed`, `cyrl:resync`,
#                      `media:regenerate` kabi bir martalik buyruqlar (`docker compose run tools ...`).
#
# Build (repo ildizidan): docker build --build-arg GIT_SHA=$(git rev-parse HEAD) -t blog-odya .
#
# `NEXT_PUBLIC_*`, MEDIA_PUBLIC_URL, S3_ENDPOINT, SENTRY_DSN — BUILD vaqtida kerak: ular brauzer
# bundle'iga va `next.config.ts` dagi CSP/xavfsizlik sarlavhalariga yoziladi (build'dan keyin
# o'zgartirib bo'lmaydi). Bu yerga faqat ommaviy qiymatlar beriladi — sirlar emas.

ARG NODE_VERSION=24
ARG PNPM_VERSION=11.1.2

FROM node:${NODE_VERSION}-bookworm-slim AS base
ARG PNPM_VERSION
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    NEXT_TELEMETRY_DISABLED=1 \
    TURBO_TELEMETRY_DISABLED=1 \
    CI=1
# `packageManager` (package.json) bilan bir xil versiya bo'lishi kerak.
RUN corepack enable && corepack prepare pnpm@${PNPM_VERSION} --activate
WORKDIR /app

# --- deps: faqat manifest'lar o'zgarganda qayta ishlaydi ---
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY packages/guidelines/package.json packages/guidelines/
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store

# --- build ---
FROM deps AS build
COPY . .
ARG NEXT_PUBLIC_SITE_URL=https://blog.odya.uz
ARG MEDIA_PUBLIC_URL=https://media.odya.uz
ARG S3_ENDPOINT
ARG SENTRY_DSN
ARG NEXT_PUBLIC_SENTRY_DSN
ENV NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL} \
    MEDIA_PUBLIC_URL=${MEDIA_PUBLIC_URL} \
    S3_ENDPOINT=${S3_ENDPOINT} \
    SENTRY_DSN=${SENTRY_DSN} \
    NEXT_PUBLIC_SENTRY_DSN=${NEXT_PUBLIC_SENTRY_DSN}
# `build` skripti heap'ni 8 GB gacha oshiradi — build mashinasida kamida ~8 GB RAM kerak.
RUN pnpm --filter @blog-odya/web build

# --- tools: migratsiya va bir martalik skriptlar ---
FROM build AS tools
ENV NODE_ENV=production
CMD ["pnpm", "--filter", "@blog-odya/web", "migrate"]

# --- runner (default target) ---
FROM node:${NODE_VERSION}-bookworm-slim AS runner
ARG GIT_SHA
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    NODE_OPTIONS=--no-deprecation \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    GIT_SHA=${GIT_SHA}
WORKDIR /app
# `outputFileTracingRoot` = monorepo ildizi, shuning uchun server.js `apps/web/` ichida.
COPY --from=build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /app/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
# `/api/health` DB'ni ham tekshiradi (503 — DB ishlamayapti). Payload shu so'rovda ishga tushadi.
HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "apps/web/server.js"]
