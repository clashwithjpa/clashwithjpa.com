ARG NODE_IMAGE=node:26-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    CI=true
WORKDIR /app
COPY package.json ./
RUN npm install -g --allow-scripts=pnpm "$(node -p 'require("./package.json").packageManager')"

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages ./packages
# The lockfile lists web as an importer, so a frozen install needs its manifest.
COPY apps/web/package.json ./apps/web/
COPY apps/server ./apps/server
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter "server..."
RUN pnpm --filter "server..." run build
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm deploy --filter server --prod /out

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    PORT=3000
WORKDIR /app
COPY --from=build /out ./
# Optional and untracked. The bracket glob lets the COPY match nothing instead of failing when the lookup hasn't been generated.
COPY apps/server/scripts/migrations/datasets/import_lookup.jso[n] ./scripts/migrations/datasets/
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=3 \
    CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["sh", "-c", "node dist/migrate-prod.js && exec node --import ./dist/lib/instrument.js dist/index.js"]
