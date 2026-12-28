# Two images from one file:
#   setup:    prepares the passwords, the databases and the tables. Runs once at each start.
#   services: Core, Image and AI, each as an HTTP process or a worker. The command picks which one.
FROM node:26-slim AS base
WORKDIR /app
# Prisma needs OpenSSL to run migrations.
RUN apt-get update && apt-get install --yes --no-install-recommends ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/*

FROM base AS pnpm
RUN npm install --global pnpm@12.21.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# Downloads every library once. Later steps only copy from here, so a code change is fast to build.
RUN pnpm fetch && rm -rf node_modules

FROM pnpm AS build
COPY tsconfig.base.json ./
COPY packages packages
COPY services services
RUN pnpm install --offline --frozen-lockfile --filter vie --filter "{./services/*}..."
RUN pnpm exec tsc -b services/core services/image services/ai
RUN mkdir /built && cp --recursive --parents packages/*/dist services/*/dist /built

FROM pnpm AS libraries
COPY packages packages
COPY services services
# Keeps the package.json files and drops the source code.
RUN find packages services -mindepth 2 -maxdepth 2 ! -name package.json -exec rm -r {} +
# The scripts only create the Prisma client, which the build step has already done.
RUN pnpm install --offline --frozen-lockfile --prod --ignore-scripts --filter "{./services/*}..."
# Smaller: drops the parts of Prisma for other databases, and files that only an editor or a debugger reads.
RUN find node_modules/.pnpm/@prisma+client*/node_modules/@prisma/client/runtime -type f \
    \( -name "query_compiler_small_*" -o -name "query_compiler_fast_*" ! -name "*.postgresql.*" -o -name "wasm-compiler-edge*" \) -delete \
  && find node_modules -type f \( -name "*.map" -o -name "*.d.ts" -o -name "*.d.mts" -o -name "*.d.cts" \) -delete

FROM pnpm AS setup-libraries
COPY services services
RUN find services -mindepth 2 -maxdepth 2 ! -name package.json ! -name "prisma*" -exec rm -r {} +
# Without the first line, pnpm also installs the test and lint tools of the whole project.
# The scripts only create the Prisma client, which migrations do not need.
RUN rm package.json \
  && for service in services/*; do npm pkg delete scripts --prefix "$service"; done
RUN pnpm install --offline --frozen-lockfile --dev --filter "./services/*"

FROM base AS setup
# No update messages and no usage statistics from Prisma.
ENV PRISMA_HIDE_UPDATE_MESSAGE=1 CHECKPOINT_DISABLE=1
RUN apt-get update && apt-get install --yes --no-install-recommends postgresql-client \
  && rm -rf /var/lib/apt/lists/*
COPY --from=setup-libraries /app/node_modules node_modules
COPY --from=setup-libraries /app/services services
COPY infrastructure/docker/postgres/create-databases.sh infrastructure/docker/setup/*.sh /setup/

FROM base AS services
ENV NODE_ENV=production
COPY --from=libraries /app ./
COPY --from=build /built ./
# A new volume copies this folder, so the photos belong to the user below.
RUN mkdir -p /data/photos && chown node:node /data/photos
USER node
