# The whole of VIE in one image, for the free plan of Render. See start.mjs.
# The steps are the same as in infrastructure/docker/{services,web}.Dockerfile, where they are
# explained. Render builds one file, and the last step in it.
FROM node:26-slim AS base
WORKDIR /app
RUN apt-get update && apt-get install --yes --no-install-recommends ca-certificates openssl postgresql-client \
  && rm -rf /var/lib/apt/lists/*

FROM base AS pnpm
RUN npm install --global pnpm@12.21.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch && rm -rf node_modules

FROM pnpm AS build
COPY tsconfig.base.json ./
COPY packages packages
COPY services services
COPY apps apps
RUN pnpm install --offline --frozen-lockfile
RUN pnpm exec tsc -b services/core services/image services/ai
RUN mkdir /built && cp --recursive --parents packages/*/dist services/*/dist /built
# All parts run in one container, so they reach each other at 127.0.0.1.
ENV CORE_URL=http://127.0.0.1:4000 IMAGE_URL=http://127.0.0.1:4001 \
  NEXT_PUBLIC_VIE_HOSTED=1 NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @vie/web build

FROM pnpm AS libraries
COPY packages packages
COPY services services
RUN find packages services -mindepth 2 -maxdepth 2 ! -name package.json -exec rm -r {} +
RUN pnpm install --offline --frozen-lockfile --prod --ignore-scripts --filter "{./services/*}..."
RUN find node_modules/.pnpm/@prisma+client*/node_modules/@prisma/client/runtime -type f \
    \( -name "query_compiler_small_*" -o -name "query_compiler_fast_*" ! -name "*.postgresql.*" -o -name "wasm-compiler-edge*" \) -delete \
  && find node_modules -type f \( -name "*.map" -o -name "*.d.ts" -o -name "*.d.mts" -o -name "*.d.cts" \) -delete

# Only for the migrations.
FROM pnpm AS setup
COPY services services
RUN find services -mindepth 2 -maxdepth 2 ! -name package.json ! -name "prisma*" -exec rm -r {} +
RUN rm package.json \
  && for service in services/*; do npm pkg delete scripts --prefix "$service"; done
RUN pnpm install --offline --frozen-lockfile --dev --filter "./services/*"

FROM base
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PRISMA_HIDE_UPDATE_MESSAGE=1 CHECKPOINT_DISABLE=1 \
  MALLOC_ARENA_MAX=2 UV_THREADPOOL_SIZE=2
COPY --from=libraries /app ./
COPY --from=build /built ./
COPY --from=build /app/apps/web/.next/standalone web
COPY --from=build /app/apps/web/.next/static web/apps/web/.next/static
COPY --from=setup /app/node_modules setup/node_modules
COPY --from=setup /app/services setup/services
COPY infrastructure/docker/postgres/create-databases.sh infrastructure/docker/postgres/
COPY infrastructure/render/start.mjs infrastructure/render/
USER node
CMD ["node", "infrastructure/render/start.mjs"]
