# Konteks build = root repo: docker build -f docker/api.Dockerfile -t changxue/api:dev .
FROM node:22-slim AS build
WORKDIR /app
COPY api/package*.json ./
RUN npm ci
COPY api/tsconfig.json ./
COPY api/src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-slim
ARG VERSION=dev
# YTDLP_VERSION=latest = rilis terbaru. Untuk build yang bisa diulang, pin: --build-arg YTDLP_VERSION=2025.xx.xx
ARG YTDLP_VERSION=latest
LABEL org.opencontainers.image.title="changxue-api" org.opencontainers.image.version="$VERSION"
# tini = PID 1 yang meneruskan SIGTERM ke Node. python3 dibutuhkan skrip yt-dlp.
RUN apt-get update \
 && apt-get install -y --no-install-recommends tini python3 ca-certificates curl \
 && if [ "$YTDLP_VERSION" = "latest" ]; then YT_URL=https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp; \
    else YT_URL=https://github.com/yt-dlp/yt-dlp/releases/download/${YTDLP_VERSION}/yt-dlp; fi \
 && curl -fsSL "$YT_URL" -o /usr/local/bin/yt-dlp \
 && chmod 755 /usr/local/bin/yt-dlp \
 && apt-get purge -y curl && apt-get autoremove -y \
 && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production XDG_CACHE_HOME=/tmp
WORKDIR /app
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node api/package.json api/openapi.yaml ./
USER node
EXPOSE 5000
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "dist/server.js"]
