# syntax=docker/dockerfile:1.20
# Deux images, construites par GitHub Actions :
#   site : le site, le worker et les commandes. Ni TypeScript, ni outils de développement.
#   outils : migrations de la base, sauvegardes, et les fichiers de ce dossier « deploiement ».
FROM node:24.18.1-bookworm-slim@sha256:235600a8101ab264e117b1768e925532262668dc9b581ef1dd7d96ced463b8e7 AS node

FROM node AS build
WORKDIR /build
ENV CI=true NUXT_TELEMETRY_DISABLED=1
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
RUN npm install --global pnpm@11.18.0
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm build && pnpm build:tools

FROM node AS site
LABEL org.opencontainers.image.title="YourFavoriteDoula : site et worker"
WORKDIR /app
ENV NODE_ENV=production NITRO_HOST=0.0.0.0 NITRO_PORT=3000
# npm et corepack ne servent à rien ici, et leurs dépendances ont leurs propres failles
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn-*
COPY --from=build /build/.output ./
ARG VERSION=inconnue
ENV YFD_VERSION=$VERSION
USER 1000:1000
EXPOSE 3000
CMD ["node", "server/index.mjs"]

FROM postgres:18.7-alpine@sha256:8b91ad9fee480dd9c050dd82285299bd6922db2a7cf19afb00fdb936ec561ce5 AS outils
LABEL org.opencontainers.image.title="YourFavoriteDoula : migrations et sauvegardes"
RUN apk add --no-cache age bash coreutils findutils flock rclone nodejs npm openssl tar \
  && rm -f /usr/local/bin/gosu
WORKDIR /outils
COPY deploiement/migration/package.json deploiement/migration/package-lock.json ./
# npm ne lance plus les scripts des paquets. Un seul est nécessaire : celui qui télécharge le moteur des migrations
RUN npm ci --omit=dev --no-audit --no-fund \
  && node node_modules/@prisma/engines/dist/scripts/postinstall.js && ls node_modules/@prisma/engines/schema-engine-* \
  && apk del npm
COPY deploiement/migration/prisma.config.mjs ./
COPY prisma/schema.prisma ./prisma/schema.prisma
COPY prisma/migrations ./prisma/migrations
COPY deploiement/sauvegarde ./sauvegarde
COPY deploiement /deploiement
ARG VERSION=inconnue
ENV YFD_VERSION=$VERSION
USER 1000:1000
ENTRYPOINT []
CMD ["bash", "/outils/sauvegarde/veille.sh"]
