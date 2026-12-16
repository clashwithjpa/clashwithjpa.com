ARG NODE_IMAGE=node:26-slim@sha256:d1bc497dd8ceb2b022365a924f667bca16d1cfe64079911ede70f426a8346818
ARG CADDY_IMAGE=caddy:2.11-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    CI=true
WORKDIR /app
COPY package.json ./
# Pins pnpm to the root `packageManager` in this layer, so later stages never download it again
RUN npm install -g --allow-scripts=pnpm "$(node -p 'require("./package.json").packageManager')"

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages ./packages
# The lockfile lists server as an importer, so its manifest must exist for a
# frozen install. Its sources stay out, so server-only edits don't rebuild this.
COPY apps/server/package.json ./apps/server/
COPY apps/web ./apps/web
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter "web..."
# PUBLIC_* values are inlined into the bundle, so they are fixed per image.
ARG PUBLIC_SERVER_URL \
    PUBLIC_SENTRY_DSN \
    PUBLIC_SENTRY_SPOTLIGHT \
    PUBLIC_TURNSTILE_SITE_KEY
# Encoding the AVIF images takes most of a cold build, so their cache survives between builds.
RUN --mount=type=cache,id=web-imagetools,target=/app/apps/web/node_modules/.cache/imagetools \
    NODE_ENV=production pnpm --filter "web..." run build

FROM ${CADDY_IMAGE} AS runtime
# Where the Caddyfile fetches /meta link-preview cards. The public API by default; the
# full stack points it at the API container instead (docker-compose.yaml).
ARG PUBLIC_SERVER_URL
ENV API_UPSTREAM=${PUBLIC_SERVER_URL}
COPY apps/web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/web/build /srv
EXPOSE 80
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
    CMD ["wget", "-q", "--spider", "http://127.0.0.1/healthz"]
