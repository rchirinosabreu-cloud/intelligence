FROM scratch AS inputs
COPY . /

FROM node:22-bookworm-slim AS base
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl chromium fonts-liberation && rm -rf /var/lib/apt/lists/*
ENV CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium

FROM base AS build
COPY --from=inputs /package*.json ./
COPY --from=inputs /prisma/schema.prisma prisma/schema.prisma
RUN --mount=type=cache,id=intelligence-agency-npm,target=/root/.npm npm ci --prefer-offline --ignore-scripts --no-audit
COPY --from=inputs / ./
COPY --from=inputs /deploy/agency/installation.js ./config/installation.js
RUN --mount=type=cache,id=intelligence-agency-npm,target=/root/.npm \
    --mount=type=cache,id=intelligence-agency-prisma,target=/root/.cache/prisma \
    node deploy/agency/prepare-assets.mjs && npm run build && npm prune --prefer-offline --omit=dev --ignore-scripts --no-audit
# The HTTP process serves the compiled frontend. Its backend imports the shared legal entity.
RUN mkdir -p /runtime/src/components/public && cp src/components/public/legalEntity.js /runtime/src/components/public/ && \
    cp -r src/config src/constants src/content src/controllers src/lib src/middlewares src/routes src/services src/utils /runtime/src/ && \
    mkdir -p /runtime/src/assets && cp -r src/assets/fonts /runtime/src/assets/ && \
    cp -r config dist node_modules prisma public scripts package.json server.js /runtime/

FROM base AS app
ENV NODE_ENV=production AGENCY_DISTRIBUTION=true
COPY --from=build --chown=node:node /runtime/ ./
USER node
EXPOSE 3000
CMD ["npm", "start"]
