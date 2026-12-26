FROM node:26-slim AS build
WORKDIR /app
RUN npm install --global pnpm@12.21.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch && rm -rf node_modules
COPY tsconfig.base.json ./
COPY packages packages
COPY apps apps
RUN pnpm install --offline --frozen-lockfile --filter vie --filter "@vie/web..."
RUN pnpm exec tsc -b packages/contracts
# Next.js saves these addresses in its output. They are the names of the services in Docker.
ENV CORE_URL=http://core:4000 IMAGE_URL=http://image:4001 NEXT_TELEMETRY_DISABLED=1
# "1" in the file for another person: the pages then name start.sh and settings.txt, not this project.
ARG NEXT_PUBLIC_VIE_SHARED=
ENV NEXT_PUBLIC_VIE_SHARED=$NEXT_PUBLIC_VIE_SHARED
RUN pnpm --filter @vie/web build

FROM node:26-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3001
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static apps/web/.next/static
USER node
CMD ["node", "apps/web/server.js"]
